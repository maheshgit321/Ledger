import "fake-indexeddb/auto";
import Dexie from "dexie";
import {test,expect,afterEach,vi} from "vitest";
import {course,init} from "./model";
import {persist,dailyBackup,expandHistory,openLedger,rollbackMigration,restore} from "./store";
import {reconcile,retryDelay,supabase} from "./reconcile";
import {inspectAttachment} from "./validate";
import {readFileSync} from "node:fs";
const databases=[];
afterEach(()=>{for(const d of databases.splice(0))d.close()});
function fresh(name=crypto.randomUUID()){
 const d=openLedger(name);databases.push(d);return d;
}
const evidence="data:text/plain;base64,"+btoa("Synthetic attendance note");
function fixture(){
 const c=course("EX1","Lab",2,"Laboratory");
 c.files=[{name:"evidence.txt",id:"doc",url:evidence,kind:"Results"}];
 const data=init();
 return {...data,courses:[c],sessions:[{id:"s",date:data.start,start:"09:00",end:"10:00",status:"OD",od:"Approved",manual:true,evidence,cid:c.id}],tasks:[{id:"t",date:data.start,title:"Quiz",done:false}]};
}
const current=async database=>(await database.records.get("current")).data;
test("migrate v1 transactionally, abort on failure and restore original data, history and queued work",async()=>{
 const name=crypto.randomUUID(),old=new Dexie(name);
 old.version(1).stores({records:"key",history:"++seq,date"});
 const data={...fixture(),rev:crypto.randomUUID()},cloud={key:"cloud",owner:"a",base:data.rev},outbox={key:"outbox",revision:data.rev};
 await old.records.bulkPut([{key:"current",data},cloud,outbox]);
 await old.history.add({data,label:"v1",date:data.start});
 old.close();
 const failing=openLedger(name,()=>{throw Error("Interrupted upgrade")});
 await expect(failing.open()).rejects.toThrow();failing.close();
 await old.open();
 expect(old.verno).toBe(1);
 expect(await old.records.get("cloud")).toEqual(cloud);
 old.close();
 const migrated=fresh(name);
 expect(await current(migrated)).toEqual(data);
 expect(await migrated.records.get("outbox")).toEqual(outbox);
 expect((await migrated.records.get("cloud")).ancestor).toEqual(data);
 await persist({...data,name:"New label"},"Profile",migrated);
 await rollbackMigration(migrated);
 expect(await current(migrated)).toEqual(data);
 expect(await migrated.history.count()).toBe(2);
 expect(await migrated.records.get("outbox")).toEqual(outbox);
 expect(await migrated.records.get("cloud")).toEqual(cloud);
});
test("v1 preset and large backup restore retain exact attachment bytes, reject malformed data",async()=>{
 const seed={version:1,name:"Test",school:"Unit School",dept:"Synthetic",prior:0,points:0,events:[],subjects:[["1","Lab",2,"Example","S","S"]],start:"2027-01-04"};
 expect(restore(seed).courses[0].marks).toHaveLength(0);
 const d=fixture();
 d.courses[0].files.push({id:"b",name:"large.txt",url:"data:text/plain;base64,"+btoa("a".repeat(4200000))});
 const imported=restore(JSON.parse(JSON.stringify(d)));
 expect(imported).toEqual(d);
 const db=fresh();const local=await persist(imported,"Restore",db);
 const row=await db.history.toCollection().last();
 expect(await expandHistory(row,db)).toEqual(local);
 expect(()=>inspectAttachment("data:image/png;base64,"+btoa("not an image"))).toThrow();
 inspectAttachment("data:image/png;base64,"+readFileSync("docs/grid.png").toString("base64"));
 const bad=fixture();bad.courses[0].files[0].url="https://invalid.example/private";
 expect(()=>restore(bad)).toThrow();
 expect(await current(db)).toEqual(local);
},20000);
test("attachment deduplication, daily catch-up, bounded retention, concurrent tabs and quota rollback",async()=>{
 const db=fresh(),other=fresh(db.name);
 let saved=await persist(fixture(),"Setup",db);
 const stale=await current(other);
 await Promise.all([dailyBackup(db,"2030-01-01"),dailyBackup(other,"2030-01-01")]);
 expect(await db.history.where("date").equals("2030-01-01").count()).toBe(1);
 for(let i=1;i<85;i++)saved=await persist({...saved,semester:i},"Edit",db);
 expect(await db.history.count()).toBe(81);
 expect(await db.bytes.count()).toBe(1);
 await expect(persist(stale,"Concurrent",other)).rejects.toThrow("Another tab");
 const crash=vi.spyOn(db.history,"add").mockRejectedValueOnce(new DOMException("full","QuotaExceededError"));
 await expect(persist({...saved,name:"Unsaved"},"Edit",db)).rejects.toThrow("Storage is full");
 crash.mockRestore();
 expect(await current(db)).toEqual(saved);
},30000);
test("two-device sync, independent edits, offline replay, same-record conflict and tombstones",async()=>{
 const owner=crypto.randomUUID(),files=new Map();
 let remote;
 const transport={
  owner,
  async get(){return structuredClone(remote)},
  async upload(h,url){files.set(h,url)},
  async download(h){return files.get(h)},
  async put(base,next){expect(base).toBe(remote?.revision);remote=structuredClone(next)}
 };
 const a=fresh(),b=fresh();
 const setup=await persist(fixture(),"Setup",a);
 await persist({...setup,rev:undefined},"Setup",b);
 async function sync(db,extra={}){
  const d=await current(db);
  return reconcile({database:db,d,transport,save:async data=>{
    await persist({...data,rev:d.rev},"Sync",db);return true
  },...extra});
 }
 await sync(a);await sync(b);
 expect(files.size).toBe(1);
 expect(JSON.stringify(remote)).not.toContain("data:text/");
 const first=await current(a);first.tasks[0].done=true;
 await persist(first,"Task",a);
 const second=await current(b);second.courses[0].name="Edited";
 await persist(second,"Course",b);
 await sync(a);
 await expect(sync(b,{transport:{...transport,get(){throw Error("Offline")}}})).rejects.toThrow("Offline");
 expect((await b.records.get("outbox")).revision).toBe((await current(b)).rev);
 expect(retryDelay(2)).toBeGreaterThan(retryDelay(1));
 await sync(b);await sync(a);
 expect(await b.records.get("outbox")).toBeUndefined();
 expect((await current(a)).courses[0].name).toBe("Edited");
 expect((await current(b)).tasks[0].done).toBe(true);
 for(const [db,title] of [[a,"Local"],[b,"Other"]]){
  const edited=await current(db);edited.tasks[0].title=title;
  await persist(edited,"Conflict",db);
 }
 await sync(a);
 const {review}=await sync(b);
 expect(review.items).toHaveLength(1);
 await sync(b,{review,choices:{[review.items[0].key]:"cloud"}});
 expect((await current(b)).tasks[0].title).toBe("Local");
 await persist({...await current(a),tasks:[]},"Delete",a);
 await sync(a);await sync(b);
 expect(remote.body.tombstones).toContain(JSON.stringify(["tasks","t"]));
 expect((await current(b)).tasks).toHaveLength(0);
 await expect(sync(b,{transport:{...transport,owner:crypto.randomUUID()}})).rejects.toThrow("another cloud account");
 remote=undefined;
 expect((await sync(a)).review.items[0].key).toBe("workspace");
 expect(remote).toBeUndefined();
});
test("signed-out transport cannot transfer data, concurrent writes fail closed",async()=>{
 const controller=new AbortController(), auth={user:{id:crypto.randomUUID()},access_token:"synthetic"};
 const request=vi.fn(async()=>new Response("[]"));
 const transport=supabase("http://localhost","test",auth,controller.signal,request);
 await expect(transport.put(crypto.randomUUID(),{})).rejects.toThrow("changed");
 await transport.signOut();controller.abort();
 await expect(transport.get()).rejects.toThrow();
 expect(request).toHaveBeenCalledTimes(2);
});
test("legacy row migrates only with matching base and retries after response loss",async()=>{
 const db=fresh(),local=await persist(fixture(),"Setup",db);
 const owner=crypto.randomUUID(),base=local.rev;
 await db.records.put({key:"cloud",owner,base,legacy:true});
 let row={owner,revision:base,body:local},writes=0,uploads=0;
 const transport={owner,async get(){return row},async upload(){uploads++},async put(expected,next){
  expect(expected).toBe(base);row=next;writes++;throw Error("Interrupted after write");
 }};
 const sync=()=>reconcile({d:local,save:async()=>false,database:db,transport});
 await expect(sync()).rejects.toThrow(/Interrupted/);
 expect(row.body.schema).toBe(2);
 expect(uploads).toBe(1);
 await sync();
 expect(writes).toBe(1);
 expect((await db.records.get("cloud")).base).toBe(row.revision);
});
test("remote deletion uses conditional deletion and cleans only owner storage",async()=>{
 const owner=crypto.randomUUID(),auth={user:{id:owner},access_token:"synthetic"};
 const signal=new AbortController().signal;
 let row={owner,revision:crypto.randomUUID()},files=[{name:"0".repeat(64)}];
 const transport=supabase("http://localhost","test",auth,signal,async(url,{method,body})=>{
   if(url.includes("rest/v1")){
     expect(url).toContain("owner=eq."+owner);
     if(method==="DELETE"){
       expect(url).toContain("revision=eq."+row.revision);
       const gone=row;row=null;return Response.json([gone]);
     }
     return Response.json(row?[row]:[]);
   }
   if(method==="POST"){
     expect(JSON.parse(body).prefix).toBe(owner+"/");
     return Response.json(files);
   }
   expect(method).toBe("DELETE");
   expect(JSON.parse(body).prefixes).toEqual([owner+"/"+"0".repeat(64)]);
   files=[];return Response.json([]);
 });
 await transport.remove();expect(row).toBeNull();expect(files).toEqual([]);
});
