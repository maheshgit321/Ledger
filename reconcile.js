import {pack,unpack} from "./attachments";
import {merge,withoutBookkeeping,equal,tombstones} from "./sync-merge";
import {restore,db} from "./store";

export function checkOwner(owner,binding){
 if(!owner||binding&&binding.owner!==owner)throw Error("This notebook belongs to another cloud account. Use a separate browser profile.");
}
const cloneState=d=>JSON.parse(JSON.stringify(withoutBookkeeping(d)));
const workspaceConflict=(local,remote)=>[{
 key:"workspace",title:"Different workspace or no common revision",
 local:local.name+" · "+local.courses.length+" courses",
 cloud:remote.name+" · "+remote.courses.length+" courses",
}];
function conflict(items,d,remote){return {review:{items,rev:d.rev,remote:remote?.revision}}}

// Reconcile against the durable common ancestor. A failed connection leaves
// the local outbox intact. Retries refetch before sending another write.
export async function reconcile({d,save,transport,review,choices={},database=db}) {
 const {owner,signal}=transport;
 const binding=await database.records.get("cloud");
 checkOwner(owner,binding);
 async function current(){
   signal?.throwIfAborted();
   const local=(await database.records.get("current"))?.data;
   if(!d.rev||local?.rev!==d.rev)throw Error("Another tab has changes. Reload before syncing.");
   checkOwner(owner,await database.records.get("cloud"));
 }
 await current();
 const remote=await transport.get();
 if(remote&&remote.owner!==owner)throw Error("Invalid account response.");
 if(review&&(review.remote!==remote?.revision||review.rev!==d.rev))throw Error("A record changed. Review the new differences.");
 if(!remote&&binding?.base&&!review)return conflict([{key:"workspace",title:"Cloud record removed",local:"Upload this local record again",cloud:"Keep local data and disconnect"}],d,remote);
 if(!remote&&review&&choices.workspace==="cloud"){
   await disconnect(database,owner);return {disconnected:true};
 }
 const local=await pack(cloneState(d));
 const legacy=remote&&!remote.body?.state;
 const raw=legacy?remote.body:remote?.body?.state;
 const remoteState=remote?cloneState(raw):undefined;
 let goal=local.state, removals=[];
 const previous=binding?.ancestor?cloneState(binding.ancestor):null;
 // The initial v1 row is the ancestor only when it matches our known base.
 if(remote){
  if(!legacy&&remote.body.schema!==2)throw Error("Unsupported cloud version. Update Ledger.");
  const ancestor=previous??(remote.revision===binding?.base?remoteState:null);
  if(!ancestor||ancestor.uid!==d.uid||ancestor.uid!==remoteState.uid){
    if(!equal(local.state,remoteState)&&(!review||!choices.workspace)){
     return conflict(workspaceConflict(d,remoteState),d,remote);
    }
    if(choices.workspace==="cloud")goal=remoteState;
  }else{
    const base=await pack(ancestor);
    const origin=legacy?(await pack(remoteState)).state:remoteState;
    const result=merge(base.state,local.state,origin,review?choices:{});
    if(result.conflicts.length)return conflict(result.conflicts,d,remote);
    goal=result.state;
  }
  removals=tombstones(remoteState,goal,remote.body.tombstones||[]);
 }
 const legacyFiles=legacy?(await pack(remoteState)).files:new Map();
 const hydrated=restore(await unpack(goal,hash=>local.files.get(hash)??legacyFiles.get(hash)??transport.download(hash)));
 const {state,files}=await pack(hydrated);
 const write=!remote||legacy||!equal(state,remoteState);
 let revision=remote?.revision;
 if(write){
  for(const [hash,url] of files){
    if(!legacy&&remote&&JSON.stringify(remoteState).includes('"ledgerBlob":"'+hash+'"'))continue;
    await transport.upload(hash,url);
  }
  await current();
  revision=crypto.randomUUID();
  await transport.put(remote?.revision,{owner,revision,body:{schema:2,state,tombstones:removals},updated_at:new Date().toISOString()});
 }
 await current();
 if(!equal(state,local.state)&&!await save(hydrated,"Cloud reconciliation"))throw Error("Local changes could not be applied. Retry after reloading.");
 signal?.throwIfAborted();
 await database.transaction("rw",database.records,async()=>{
  const now=await database.records.get("cloud");
  checkOwner(owner,now);
  if(now?.base!==binding?.base)throw Error("Another tab synced first. Review again.");
  const latest=(await database.records.get("current"))?.data;
  if(!latest||!equal(cloneState(latest),cloneState(hydrated)))throw Error("Local record changed. Sync again.");
  await database.records.put({key:"cloud",owner,base:revision,ancestor:state});
  await database.records.delete("outbox");
 });
 return {synced:true};
}
export async function disconnect(database,owner){
 await database.transaction("rw",database.records,async()=>{
   checkOwner(owner,await database.records.get("cloud"));
   await database.records.bulkDelete(["cloud","outbox"]);
 });
}
export const retryDelay=failures=>Math.min(120000,2000*2**Math.min(failures,6));

export function supabase(url,key,auth,signal,request=fetch) {
 const owner=auth.user.id;
 if(!/^[0-9a-f-]{36}$/i.test(owner))throw Error("Invalid cloud account ID.");
 const row="/rest/v1/ledger_workspaces",table=row+"?owner=eq."+owner;
 const bucket="/storage/v1/object/ledger-private";
 const object=hash=>{
   if(!/^[a-f0-9]{64}$/.test(hash))throw Error("Invalid file reference.");
   return bucket+"/"+owner+"/"+hash;
 };
 async function api(path,method="GET",body,allowConflict=false){
    signal?.throwIfAborted();
    const bytes=typeof body==="string";
    const response=await request(url+path,{
      signal,method,cache:"no-store",redirect:"error",
      headers:{apikey:key,Authorization:"Bearer "+auth.access_token,
      "Content-Type":bytes?"application/octet-stream":"application/json",
      Prefer:"return=representation"},
      body:body===undefined?undefined:bytes?body:JSON.stringify(body)
    });
    if(allowConflict&&[400,409].includes(response.status))return null;
    if(!response.ok){
      const error=Error(response.status===401?"Cloud login expired. Sign in again.":"Cloud request failed ("+response.status+"). Check connectivity and access policies.");
      error.status=response.status;throw error;
    }
    return response;
 }
 const get=async()=> (await(await api(table)).json())[0];
 const download=async hash=>(await api(object(hash))).text();
 return {
  get,owner,signal,download,
  async upload(hash,data){
    if(!await api(object(hash),"POST",data,true)&&await download(hash)!==data)throw Error("Attachment conflict. Retry with the original file.");
  },
  async put(base,body){
    const result=await api(base?table+"&revision=eq."+encodeURIComponent(base):row,base?"PATCH":"POST",body);
    const rows=await result.json();
    if(rows.length!==1||rows[0].revision!==body.revision)throw Error("Cloud changed while syncing. Review again.");
  },
  async remove(){
    const record=await get();
    if(record){
      const result=await api(table+"&revision=eq."+encodeURIComponent(record.revision),"DELETE");
      if((await result.json()).length!==1)throw Error("Concurrent cloud change. Review before deleting.");
    }
    // Delete only this owner's namespace, including detached uploads after an interrupted sync.
    for(let page=0;page<1000;page++){
      const list=await(await api("/storage/v1/object/list/ledger-private","POST",{prefix:owner+"/",limit:100})).json();
      if(!list.length)return;
      if(await get())throw Error("Another device recreated the record. Deletion stopped.");
      const prefixes=list.map(f=>{
        if(!/^[a-f0-9]{64}$/.test(f.name))throw Error("Unexpected storage entry. Check the private bucket.");
        return owner+"/"+f.name;
      });
      await api(bucket,"DELETE",{prefixes});
    }
    throw Error("Some objects remain. Retry cloud deletion.");
  },
  signOut:()=>api("/auth/v1/logout?scope=local","POST"),
 };
}
