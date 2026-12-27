// Conflict keys identify a single stable entity (or one scalar setting).
// A course including its marked plan is atomic so no merge changes a
// maximum without its associated scores.
export type LedgerState = Record<string,unknown>
type Entity = LedgerState & {id:string}
type Choice = "local"|"cloud"
export type Choices = Record<string,Choice>
export type Conflict = {key:string, title:string, local:string, cloud:string}
function normalized(x:unknown):unknown{
 if(Array.isArray(x))return x.map(normalized);
 if(x&&typeof x==="object")return Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b,"en")).map(([k,v])=>[k,normalized(v)]));
 return x;
}
export const equal=(a:unknown,b:unknown)=>JSON.stringify(normalized(a))===JSON.stringify(normalized(b));
function entities(x:unknown):x is Entity[]{
 return Array.isArray(x)&&x.every(y=>y&&typeof y.id==="string")&&new Set(x.map(y=>y.id)).size===x.length;
}
function summary(x:unknown){
 if(x===undefined)return "Deleted";
 if(typeof x!=="object"||x===null)return String(x).slice(0,160);
 const {name,title,code,date,start,status}=x as LedgerState;
 return [code,name,title,date,start,status].filter(Boolean).join(" ").slice(0,160)||"Updated";
}
export const entityKey=(k:string,id:string)=>JSON.stringify([k,id]);
const ignored=["rev","at","subjects"];
export const withoutBookkeeping=(s:LedgerState)=>Object.fromEntries(Object.entries(s).filter(([k])=>!ignored.includes(k)));
export function merge(base:LedgerState,local:LedgerState,cloud:LedgerState,choices:Choices={}){
 const conflicts:Conflict[]=[],out:LedgerState={};
 function choose(key:string,label:string,b:unknown,l:unknown,r:unknown){
  if(equal(l,r)||equal(r,b))return l;
  if(equal(l,b))return r;
  if(choices[key])return choices[key]==="local"?l:r;
  const detail=(v:unknown)=>v===undefined?"Deleted":JSON.stringify(v,(k,value)=>["evidence","url"].includes(k)?"[attachment]":value);
  conflicts.push({key,title:label+" · "+summary(l??r),local:detail(l),cloud:detail(r)});
  return l;
 }
 for(const k of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(cloud)])){
  if(ignored.includes(k))continue;
  const b=base[k],l=local[k],r=cloud[k];
  if(equal(l,r)||equal(r,b)||equal(l,b)){
    const chosen=equal(l,b)?r:l;
    if(chosen!==undefined)out[k]=chosen;
  }else if((b===undefined||entities(b))&&entities(l)&&entities(r)){
    const old=new Map((b||[]).map(x=>[x.id,x])),left=new Map(l.map(x=>[x.id,x])),right=new Map(r.map(x=>[x.id,x]));
    const records=[];
    for(const id of new Set([...left.keys(),...right.keys()])){
     const winner=choose(entityKey(k,id),k,old.get(id),left.get(id),right.get(id));
     if(winner!==undefined)records.push(winner);
    }
    out[k]=records;
  }else{
   const winner=choose(JSON.stringify([k]),k,b,l,r);
   if(winner!==undefined)out[k]=winner;
  }
 }
 return {state:out,conflicts};
}
export function tombstones(previous:LedgerState,next:LedgerState,existing:string[]=[]){
 const removed=new Set(existing);
 for(const [k,v] of Object.entries(previous)){
   if(!entities(v))continue;
   const current=next[k];
   const ids=new Set(entities(current)?current.map(x=>x.id):[]);
   for(const x of v)if(!ids.has(x.id))removed.add(entityKey(k,x.id));
 }
 for(const [k,v] of Object.entries(next))if(entities(v))for(const x of v)removed.delete(entityKey(k,x.id));
 return [...removed];
}
