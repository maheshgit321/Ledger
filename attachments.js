// Wire records replace a repeated data URL with a digest. Only the current
// record and user JSON exports contain embedded bytes.
const ref = (v) => v && typeof v === "object" && Object.hasOwn(v,"ledgerBlob");
export async function digest(text){
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("");
}
function visit(node,fn,depth=0){
  if (depth>40) throw Error("Attachment nesting exceeds the supported depth.");
  for(const [k,v] of Object.entries(node)){
    if (k==="url"||k==="evidence") fn(node,k,v);
    else if(v && typeof v==="object")visit(v,fn,depth+1);
  }
}
export async function pack(data){
 const state=structuredClone(data), files=new Map(), pending=new Map(), jobs=[];
 visit(state,(o,k,v)=>{
  if(typeof v==="string" && v.startsWith("data:")){
    if(!pending.has(v))pending.set(v,digest(v));
    jobs.push(pending.get(v).then(hash=>{files.set(hash,v);o[k]={ledgerBlob:hash}}))
  }
 })
 await Promise.all(jobs);
 return {state,files};
}
export async function unpack(data,get){
 const state=structuredClone(data), requests=new Map(), jobs=[];
 visit(state,(o,k,v)=>{
   if(!ref(v))return;
   const hash=v.ledgerBlob;
   if(!/^[0-9a-f]{64}$/.test(hash))throw Error("Invalid attachment reference.");
   if(!requests.has(hash))requests.set(hash,(async()=>{
     const value=await get(hash);
     if(typeof value!=="string"||await digest(value)!==hash)throw Error("An attachment is missing or changed. Retry before applying this record.");
     return value;
   })());
   jobs.push(requests.get(hash).then(value=>{o[k]=value}));
 });
 await Promise.all(jobs);return state;
}
