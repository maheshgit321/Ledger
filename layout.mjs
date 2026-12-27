import { chromium } from "playwright"
import {seed} from './fixture.mjs'
import {AxeBuilder} from '@axe-core/playwright'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox']})
const ctx=await browser.newContext({reducedMotion:'reduce'}),p=await ctx.newPage(),errors=[]
p.on('pageerror',e=>{errors.push(e.message); console.error(e.message)})
p.setDefaultTimeout(60000)
const nav=p.locator('nav'),toggle=p.locator('#nav-key'),sheet=p.locator('.sheet')
const url=process.env.LEDGER_URL||'http://localhost:4173/'
async function measure(name,width,open){
const m=await p.evaluate(()=>{
const box=n=>{const {left,right,top,width,height}=document.querySelector(n).getBoundingClientRect();return {left,right,top,width,height}}
const root=document.documentElement
return {available:root.clientWidth,total:root.scrollWidth,s:box('.sheet'),nav:document.querySelector('nav')&&box('nav'),split:document.querySelector('.layout')&&getComputedStyle(document.querySelector('.layout')).gridTemplateColumns}
})
const check=(a,b)=>assert(Math.abs(a-b)<=1,JSON.stringify({name,width,open,m,a,b}))
check(m.s.right,m.available);check(m.total,m.available)
check(m.s.left,open&&width>=1024?240:0)
assert(m.s.height>=p.viewportSize().height-1)
if(open){check(m.nav.left,0);check(m.nav.width,width>=1024?240:Math.min(width*.86,280));check(m.nav.top,0)}
console.log(name,width,open?'open':'closed',m.s.left,m.s.right,m.split||'')
}
const widths=[320,390,768,1023,1024,1280,1440,1868,1920,2560]
const go=async name=>{if(!await nav.isVisible())await toggle.click();await nav.getByRole('button',{name:new RegExp('^'+name)}).click()}
try{
await p.goto(url)
await p.getByText('Start blank').waitFor()
for(const width of widths){await p.setViewportSize({width,height:640});await measure('Setup',width,false)}
await p.locator('input[type=file]').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(seed))})
await toggle.waitFor();await p.evaluate(()=>document.fonts.ready)
assert.deepEqual(await p.evaluate(()=>Array.from(document.fonts,x=>x.status)),['loaded','loaded','loaded'])
for(const width of widths){
await p.setViewportSize({width,height:width===390?844:width===1024?420:1080})
await p.waitForTimeout(100)
for(const open of [false,true]){
if(open)await toggle.click()
await measure('Overview',width,open)
if([390,1024,1920].includes(width))await p.screenshot({path:'evidence/after/'+width+'-'+(open?'open':'closed')+'.png'})
}
if(width<1024){
for(let i=0;i<14;i++){await p.keyboard.press('Tab');assert(await p.evaluate(()=>!!document.activeElement.closest('dialog')))}
await p.keyboard.press('Escape')
await p.waitForFunction(()=>document.activeElement?.id==='nav-key'&&document.documentElement.style.overflow!=='hidden')
await toggle.click();await p.mouse.click(width-3,40);await nav.waitFor({state:'hidden'})
}else await toggle.click()
}
const issues={}
for(const width of [320,1024,1920]){
await p.setViewportSize({width,height:width===1920?1080:650})
await p.waitForTimeout(100)
for(const name of ['Today','Calendar','Attendance','Simulator','Analytics','Inbox','Settings','Courses','Overview']){
await go(name);if(name!=='Overview')await p.getByRole("heading",{name,exact:true}).first().waitFor()
await p.waitForTimeout(100)
if(width<1024){await measure(name,width,false);await toggle.click()}
await measure(name,width,true)
if(width>=1024)await toggle.click();else await p.keyboard.press('Escape')
await measure(name,width,false)
if(width===1024){
 const result=await new AxeBuilder({page:p}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()
 issues[name]=result.violations.map(v=>[v.id,v.nodes.slice(0,5).map(n=>n.target)])
}
}}
writeFileSync('evidence/after/axe.json',JSON.stringify(issues,null,2))
await toggle.click();await p.reload();await nav.waitFor({state:'visible'});await measure('Reload',1920,true)
await p.setViewportSize({width:960,height:540});await nav.waitFor({state:'hidden'});await measure('200% layout equivalent',960,false)
await p.setViewportSize({width:1920,height:1080});await nav.waitFor({state:'visible'})
await go('Settings')
await p.getByLabel('Dark mode').check()
await p.getByLabel('name',{exact:true}).fill('LongProfileName'.repeat(9))
await p.getByRole('button',{name:'Save settings'}).click()
await p.locator('.dark').waitFor()
await go('Overview');await measure('Dark',1920,true)
await p.emulateMedia({media:'print'});await measure('Print',1920,false)
await p.emulateMedia({media:'screen',reducedMotion:'no-preference'})
for(let i=0;i<7;i++)await toggle.click()
await p.waitForTimeout(430);await measure('Rapid',1920,false)
await p.setViewportSize({width:320,height:430});await p.waitForTimeout(250);await measure('Long name',320,false)
await p.locator('#goal').selectOption("9.45+ SGPA");await p.locator('#goal').selectOption('9.00 SGPA')
await p.waitForFunction(()=>document.querySelector('.metrics strong .sr')?.textContent==='9.000')
await p.waitForFunction(()=>document.querySelector('.metrics strong span[aria-hidden]')?.textContent==='9.000')
assert.equal(await sheet.locator('strong span[aria-hidden]').first().textContent(),'9.000')
await p.getByRole('button',{name:'Control Systems I'}).click()
await p.getByRole('button',{name:"Load Theory example"}).click()
await measure('Editor',320,false)
await p.getByLabel('Score /').first().press('Control+k')
assert(await p.getByRole('heading',{name:'Control Systems I',exact:true}).first().isVisible())
assert.deepEqual(errors,[]);console.log('Layout assertions passed')
}finally{await browser.close()}
