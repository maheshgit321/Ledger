import {chromium} from "playwright"
import assert from "node:assert/strict"
import {createServer} from "node:http"
import {cpSync,mkdtempSync,readFileSync,readdirSync} from "node:fs"
import {tmpdir} from "node:os"
import {extname,join,relative} from "node:path"
if(!process.env.LEDGER_PREVIOUS_DIST)throw Error("Set LEDGER_PREVIOUS_DIST to an unmodified v1 dist folder.")
const tmp=mkdtempSync(join(tmpdir(),"ledger-upgrade-"))
const previous=process.env.LEDGER_PREVIOUS_DIST
const updated=join(tmp,"current")
cpSync("dist",updated,{recursive:true})
function serve(dir){
 const files=new Map()
 for(const f of readdirSync(dir,{recursive:true,withFileTypes:true})){
   if(!f.isFile())continue
   const p=join(f.parentPath,f.name)
   files.set("/"+relative(dir,p).replaceAll("\\","/"),p)
 }
 return files
}
const oldFiles=serve(previous),newFiles=serve(updated)
let files=oldFiles
const mime={".js":"text/javascript",".mjs":"text/javascript",".html":"text/html",".css":"text/css",".png":"image/png",".webmanifest":"application/manifest+json"}
const server=createServer((req,res)=>{
 const path=files.get(req.url==="/"?"/index.html":req.url)
 if(!path){res.writeHead(404);res.end();return}
 res.writeHead(200,{"Content-Type":mime[extname(path)]||"application/octet-stream","Cache-Control":"no-store"})
 res.end(readFileSync(path))
})
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve))
const url="http://127.0.0.1:"+server.address().port+"/"
const browser=await chromium.launch({executablePath:process.env.CHROME,args:["--no-sandbox"]})
const context=await browser.newContext()
const failures=[]
context.on("page",p=>p.on("pageerror",e=>failures.push(e.message)))
async function launch(){
 const p=await context.newPage()
 await p.goto(url)
 await p.evaluate(async()=>{await navigator.serviceWorker.ready})
 await p.waitForFunction(()=>!!navigator.serviceWorker.controller)
 return p
}
async function read(p){
 return p.evaluate(()=>new Promise((resolve,reject)=>{
   const r=indexedDB.open("Ledger")
   r.onerror=()=>reject(r.error)
   r.onsuccess=()=>{
    const db=r.result
    const tx=db.transaction(["records","history"])
    const current=tx.objectStore("records").get("current"),hist=tx.objectStore("history").count()
    tx.oncomplete=()=>{db.close();resolve({data:current.result?.data,version:db.version,count:hist.result})}
   }
 }))
}
try{
 const first=await launch()
 const seed={version:1,name:"Synthetic",school:"School",dept:"ICE",semester:4,start:"2027-01-04",prior:65,points:489,reported:7.52,events:[],subjects:[["EX101","Course",4,"Test course","A","S"]]}
 await first.locator('input[type="file"]').first().setInputFiles({name:"fixture.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(seed))})
 await first.getByText("Course",{exact:true}).first().waitFor()
 const old=await read(first)
 assert.equal(old.version,10)
 const oldCache=await first.evaluate(()=>caches.keys())
 assert(oldCache.some(key=>key.startsWith("ledger-")))
 files=newFiles
 await first.evaluate(async()=>{
   const reg=await navigator.serviceWorker.ready
   await reg.update()
   const pending=reg.installing||reg.waiting
   if(pending&&!["installed","activated"].includes(pending.state))await new Promise((resolve,reject)=>pending.addEventListener("statechange",()=>{if(["installed","activated"].includes(pending.state))resolve();if(pending.state==="redundant")reject(Error("Update failed"))}))
 })
 await first.close()
 const next=await launch()
 await next.getByText("Course",{exact:true}).first().waitFor()
 const after=await read(next)
 assert.equal(after.version,20)
 assert.deepEqual(after.data,old.data)
 assert(after.count>=old.count)
 const newCache=await next.evaluate(()=>caches.keys())
 assert(!newCache.some(key=>oldCache.includes(key)))
 console.log("v1 cache upgraded, record identical, all history rows retained")
 const other=await launch()
 await other.getByText("Course",{exact:true}).first().waitFor()
 await next.selectOption("#goal","9.45+ SGPA")
 await next.waitForFunction(()=>document.querySelector("#goal").value==="9.45+ SGPA")
 await next.waitForTimeout(500)
 const committed=await read(next)
 assert.equal(committed.data.goal,"9.45+ SGPA")
 await other.selectOption("#goal","9.00 SGPA")
 await other.getByText(/Another tab changed/).first().waitFor()
 assert.deepEqual((await read(other)).data,committed.data)
 await other.close()
 console.log("Stale second tab rejected without overwriting the newer change")
 await context.setOffline(true)
 await next.reload()
 await next.getByText("Course",{exact:true}).first().waitFor()
 assert.equal(await next.locator("#goal").inputValue(),"9.45+ SGPA")
 assert.deepEqual((await read(next)).data,committed.data)
 assert.deepEqual(failures,[])
 console.log("Post-upgrade offline reload preserved the committed revision")
}finally{
 await browser.close()
 server.closeAllConnections()
 server.close()
}
