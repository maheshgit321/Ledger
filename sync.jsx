import {ask} from "./dialogs";
import React,{useEffect,useRef,useState,useSyncExternalStore} from "react";
import {db,rollbackMigration} from "./store";
import {B} from "./ui";
import {checkOwner,disconnect,reconcile,retryDelay,supabase} from "./reconcile";
const url=import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/,""),key=import.meta.env.VITE_SUPABASE_KEY;
const enabled=!!(url&&key);
const subscribers=new Set();
const subscribe=fn=>{subscribers.add(fn);return()=>subscribers.delete(fn)};
let state={msg:"Local only"};
const snapshot=()=>state;
function update(patch){state={...state,...patch};for(const fn of subscribers)fn()}
function forget(msg){
 state.controller?.abort();state={msg};update({});
}
async function signIn(data){
 if(!/^https:\/\//.test(url)&&!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url))throw Error("Use HTTPS for cloud credentials.");
 const controller=new AbortController();
 update({controller,busy:true,msg:"Signing in…"});
 const response=await fetch(url+"/auth/v1/token?grant_type=password",{
   method:"POST",headers:{apikey:key,"Content-Type":"application/json"},signal:controller.signal,redirect:"error",body:JSON.stringify(data)
 });
 if(!response.ok)throw Error("Sign-in failed. Check your email, password and service configuration.");
 const auth=await response.json();
 const binding=await db.records.get("cloud");
 checkOwner(auth.user.id,binding);
 const pending=await db.records.get("outbox");
 controller.signal.throwIfAborted();
 update({transport:supabase(url,key,auth,controller.signal),busy:false,auto:false,
   msg:pending?"Local changes queued. Review before syncing.":"Signed in. Review before syncing."});
}
async function sync(d,save,auto=false,review,choices){
 const {transport,busy}=state;
 if(busy||!transport)return;
 update({busy:true,msg:"Checking changes…"});
 try{
   const result=await reconcile({d,save,transport,review,choices});
   if(transport!==state.transport)return;
   if(result.disconnected)return forget("Disconnected. Local data retained.");
   update({review:result.review,auto:result.review?false:auto,failures:0,busy:false,
    msg:result.review?"Resolve differences in Settings.":auto?"Automatic sync on":"Synced"});
 }catch(e){
   if(transport!==state.transport)return;
   if(e.status===401)return forget(e.message);
   update({busy:false,review:null,auto,failures:(state.failures||0)+1,msg:e.message+(auto?" · retry queued":"")});
 }
}
export function useAutoSync(d,save){
 const s=useSyncExternalStore(subscribe,snapshot);
 const saveRef=useRef(save);
 saveRef.current=save;
 useEffect(()=>{
   if(!enabled||!d?.rev||!s.transport||s.busy||!s.auto||s.review)return;
   const run=()=>{if(navigator.onLine)sync(d,saveRef.current,true)};
   let stopped=false, timer;
   db.records.get("outbox").then(pending=>{
     if(stopped)return;
     timer=setTimeout(run,s.failures?retryDelay(s.failures):pending?1200:45000);
   });
   window.addEventListener("online",run);
   return()=>{stopped=true;clearTimeout(timer);window.removeEventListener("online",run)};
 },[s,d]);
 return enabled?s.msg:"";
}
export function Sync({d,save}){
 const {transport,busy,msg,auto,review}=useSyncExternalStore(subscribe,snapshot);
 const [choices,C]=useState({}),[backup,R]=useState(false),[usage,U]=useState("");
 useEffect(()=>{
  db.checkpoints.get("migration/v1").then(x=>R(!!x?.rows[0]));
  navigator.storage?.estimate?.().then(({quota,usage})=>U(Math.ceil(usage/1048576)+" MB used of about "+Math.round(quota/1048576)+" MB")).catch(()=>{});
 },[d.rev]);
 useEffect(()=>C({}),[review]);
 async function action(fn){try{await fn()}catch(e){if(e.name!=="AbortError")update({busy:false,msg:e.message})}}
 return <article><h2>Storage and sync</h2>
 <p>{usage} · Last 80 edits and 31 daily checkpoints. Pre-upgrade history stays available. Keep private JSON exports outside the browser.</p>
 {backup&&<B run={()=>action(async()=>{
if(await ask("restore","Restore pre-upgrade snapshot?","Restore snapshot","Restore the pre-upgrade record and its pending sync state? Export current work first. This preserves your later history.",{commit:async()=>{forget("Disconnected");await rollbackMigration()}}))location.reload()

 })}>Restore pre-upgrade snapshot</B>}
 {!enabled?<p>Cloud disabled. Configure Supabase, the protected bucket and account policies to enable it.</p>:
 <>
 {!transport?<form onSubmit={e=>{
 e.preventDefault();const data=Object.fromEntries(new FormData(e.target));e.target.reset();action(()=>signIn(data))
 }}>
 <div className="row"><input aria-label="Email" autoComplete="username" type="email" name="email" required/><input aria-label="Password" autoComplete="current-password" type="password" name="password" required/><button disabled={busy}>Sign in</button></div></form>:
 <>
 <p>Use one owner per browser profile. Sync includes documents, scores and attendance. Auto-sync runs while Ledger is open and stops on sign-out or reload.</p>
 <div className="row">
 <B disabled={busy} run={()=>{ask("import","Review and sync","Sync now","Compare this workspace and sync all changes and files with your private account?",{loading:"Syncing…",commit:async()=>{await sync(d,save);if(state.failures)throw Error(state.msg)}})}}>Review and sync</B>
 <B disabled={busy||!!review} run={()=>{if(auto)update({auto:false,msg:"Automatic sync paused"});else ask("warning","Enable automatic sync?","Enable sync","Allow automatic uploads and downloads of your private workspace and files during this session?",{loading:"Syncing…",commit:()=>sync(d,save,true)})}}>{auto?"Pause sync":"Enable automatic sync"}</B>
 <B run={()=>{transport.signOut().catch(()=>{});forget("Signed out locally. Queued edits retained.")}}>Sign out</B>
 <B disabled={busy} run={()=>action(async()=>{
await ask("delete","Delete cloud copy?","Delete cloud copy","Type DELETE CLOUD to remove this account’s cloud record and files. The local copy stays.",{initial:"",required:"DELETE CLOUD",loading:"Deleting…",commit:async()=>{
update({busy:true,auto:false,review:null,msg:"Removing remote files…"});
try{await transport.remove();await disconnect(db,transport.owner);forget("Cloud copy removed. Local copy retained.");}catch(err){update({busy:false,msg:err.message});throw err}
}})


 })}>Delete cloud copy</B></div>
 {review&&<section><h3>Review conflicts</h3>
 <p>Independent edits combine automatically. Choose a version for each difference.</p>
 {review.items.map(i=><fieldset key={i.key}><legend>{i.title}</legend>{["local","cloud"].map(k=><label key={k}>
 <input type="radio" name={i.key} checked={choices[i.key]===k} onChange={()=>C({...choices,[i.key]:k})}/> {k}
 <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{i[k]}</pre></label>)}</fieldset>)}
 <B disabled={busy||review.items.some(i=>!choices[i.key])} run={()=>sync(d,save,false,review,choices)}>Apply selected versions</B></section>}
 </>}
 <output aria-live="polite">{msg}</output></>}
 </article>
}
