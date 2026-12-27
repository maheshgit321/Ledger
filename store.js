import {inspect} from "./validate";
import Dexie from "dexie";
import {today,init} from "./model";
import {validate} from "./engine";
import {pack,unpack} from "./attachments";

const originalSchema={records:"key",history:"++seq,date"};
const recoveryKey="migration/v1";
const coreKeys=["current","outbox","cloud"];
export function openLedger(name="Ledger",beforeCommit){
 const database=new Dexie(name);
 database.version(1).stores(originalSchema);
 // This transaction creates the backup before any v2 changes become visible.
 // Legacy history is immutable, including its attached evidence.
 database.version(2).stores({...originalSchema,bytes:"hash",checkpoints:"key"}).upgrade(async tx=>{
  const records=tx.table("records");
  const rows=await records.bulkGet(coreKeys);
  await tx.table("checkpoints").put({key:recoveryKey,rows,at:Date.now()});
  const cloud=rows[2];
  if(cloud){
    const baseRow=rows[0]?.data.rev===cloud.base?rows[0]:await tx.table("history").filter(h=>h.data?.rev===cloud.base).last();
    await records.put({...cloud,legacy:true,ancestor:baseRow?.data});
  }
  await beforeCommit?.(tx);
 });
 return database;
}
export const db=openLedger();
export async function rollbackMigration(database=db){
 await database.transaction("rw",database.checkpoints,database.records,async()=>{
   const old=await database.checkpoints.get(recoveryKey);
   if(!old?.rows[0])throw Error("No earlier local workspace found.");
   // A disconnected account must not be rebound by a rollback.
   const live=await database.records.bulkGet(coreKeys);
   if(live[2]?.owner!==old.rows[2]?.owner)throw Error("The cloud account changed. Export this record and restore the old snapshot locally instead.");
   await database.checkpoints.add({key:"rollback/"+crypto.randomUUID(),at:Date.now(),rows:live});
   await database.records.bulkDelete(coreKeys);
   await database.records.bulkPut(old.rows.filter(Boolean));
 });
}
export const expandHistory=(row,database=db)=>unpack(row.data,async hash=>(await database.bytes.get(hash))?.url);
async function addRevision(database,label,date,packed){
 const hashes=[...packed.files.keys()];
 const existing=await database.bytes.bulkGet(hashes);
 for(const [i,hash] of hashes.entries()){
   if(!existing[i])await database.bytes.add({hash,url:packed.files.get(hash)});
 }
 await database.history.add({date,label,data:packed.state,hashes,format:2});
 // Keep the latest 80 changes and the newest checkpoint from 31 distinct
 // local days. Never evict pre-migration history.
 const keep=new Set(), remove=[], dates=new Set();
 let edits=0;
 await database.history.reverse().each(row=>{
  if(row.format!==2)return;
  const daily=!dates.has(row.date)&&dates.size<31;
  dates.add(row.date);
  if(++edits<=80||daily)for(const h of row.hashes)keep.add(h);
  else remove.push(row.seq);
 });
 if(remove.length){
   await database.history.bulkDelete(remove);
   const obsolete=(await database.bytes.toCollection().primaryKeys()).filter(hash=>!keep.has(hash));
   await database.bytes.bulkDelete(obsolete);
 }
}
function storageFailure(e){
 if(/QuotaExceeded|quota|disk full/i.test(e?.name+" "+e?.message)){
  throw Error("Storage is full. Your last committed record is intact. Export JSON, free disk space or remove large attachments and retry.");
 }
 throw e;
}
export async function dailyBackup(database=db,date=today()){
 const current=(await database.records.get("current"))?.data;
 if(!current||await database.history.where("date").equals(date).count())return;
 const packed=await pack(current);
 return database.transaction("rw",database.records,database.history,database.bytes,async()=>{
   if((await database.records.get("current"))?.data.rev!==current.rev||await database.history.where("date").equals(date).count())return;
   await addRevision(database,"Daily catch-up",date,packed);
 }).catch(storageFailure)
}
export async function persist(d,label="Edit",database=db){
 const snap=structuredClone(d);
 const parent=snap.rev;
 snap.rev=crypto.randomUUID();snap.at=Date.now();
 const packed=await pack(snap);
 await database.transaction("rw",database.records,database.history,database.bytes,async()=>{
   const old=await database.records.get("current");
   if(old?.data.rev!==parent)throw Error("Another tab changed Ledger. Export unsaved work and reload before editing.");
   await database.records.put({key:"current",data:snap});
   await addRevision(database,label,today(),packed);
   const cloud=await database.records.get("cloud");
   if(cloud){
     // Coalesce offline edits. Current and this pointer commit together.
     await database.records.put({key:"outbox",owner:cloud.owner,revision:snap.rev,base:cloud.base,at:snap.at});
   }
 }).catch(storageFailure);
 return snap;
}
export function restore(x){
 inspect(x);
 if(x?.version!==1||!x.name||![x.points,x.prior].every(n=>Number.isFinite(n)&&n>=0))throw Error("Invalid Ledger record");
 if(x.subjects){
   const seeded=init(x);
   inspect(seeded);
   return seeded;
 }
 if(x.courses.some(c=>c.marks.length&&!validate(c.marks)))throw Error("Invalid assessment totals or score range. The saved record has not changed.");
 return x;
}
