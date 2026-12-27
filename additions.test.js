import {test,expect} from 'vitest'
import {deliver} from './jobs.mjs'
import {privateScore} from './imports'
import {proposals,review} from './proposals'
import {init,course,examples} from './model'
test('scheduled quiet, retry, dedup and expiry',async()=>{
const t=Date.parse('2027-01-01T12:30:00Z'),r={jobs:[{id:'1',day:'2027-01-01',time:'18:00'}],sent:[],quiet:'17:00',wake:'08:00'}
let n=0
const send=async()=>{if(++n===1)throw Error()}
await deliver(r,t,send);expect(n).toBe(0);r.quiet='22:00'
for(const ms of [0,1,61000,70000])await deliver(r,t+ms,send)
expect(n).toBe(2);r.sent=[];expect(await deliver(r,t+90000,async()=>{throw Object.assign(Error(),{statusCode:410})})).toBe(false)})
test('private statistics and reversible score proposal',()=>{
const row=privateScore('id score\nX 2\nY 4\nZ 6','Y',2,10)
expect(row.statistics.mean).toBe(4);expect(JSON.stringify(row)).not.toContain('Y')
const d=init(),c=course('NUM','Numerical Methods',3,'Numerical Methods')
c.marks=examples('Theory');d.courses.push(c)
d.proposals=proposals(d,'I got 24 out of 30 in Numerical Methods CT 1',{date:d.start},'Paste')
const x=review(d,d.proposals[0]);expect(x.next.courses[0].marks[0].raw).toBe(24);expect(c.marks[0].raw).toBe('')
})
