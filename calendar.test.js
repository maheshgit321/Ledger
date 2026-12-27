import {test,expect} from 'vitest'
import {days,revise,reconcile,parse,scheduleDiff,move,path,stats,selectedAt,clock,bulkDecision,endForecast,overlap} from './schedule'
import {skew} from './grid'
const base={
 start:'2027-01-04',classworkEndInclusive:'2027-02-01',sessions:[],slots:[],events:[],courses:[{id:'lab',code:'LAB',short:'A1'}]
}
const lab=parse('Monday 09:00-12:00 LAB room=C10 units=3')[0]
test('term edits replay effective templates while protecting evidence, history and manual decisions',()=>{
 const first=revise(base,[lab],base.start)
 first.sessions[0].status='Present'
 first.sessions[2].status='OD'
 first.sessions[2].od='Approved'
 first.sessions[2].evidence='synthetic'
 first.sessions[3].manual=true
 first.sessions[3].room='Special'
 const second=revise(first,[{...lab,start:'10:00'}],'2027-01-11')
 expect(second.sessions).toHaveLength(5)
 expect(second.sessions[1]).toMatchObject({start:'10:00',id:first.sessions[1].id})
 expect(second.sessions[0]).toEqual(first.sessions[0])
 expect(second.sessions[2]).toEqual(first.sessions[2])
 expect(second.sessions[3]).toEqual(first.sessions[3])
 expect(scheduleDiff(first.sessions,second.sessions)).toHaveLength(2)
 const extended=reconcile({...second,classworkEndInclusive:'2027-02-08'},'2027-01-04')
 expect(extended.sessions.at(-1)).toMatchObject({date:'2027-02-08',start:'10:00'})
 expect(extended.sessions[0]).toEqual(first.sessions[0])
 const cropped=reconcile({...extended,classworkEndInclusive:'2027-01-17',events:[{start:'2027-01-11',endInclusive:'2027-01-11',kind:'holiday'}]},base.start)
 expect(cropped.sessions).toEqual([first.sessions[0],first.sessions[2],first.sessions[3]])
 expect(reconcile(second,'2027-01-04')).toEqual(second)
})
test('repeat move, unresolved date, cancellation, and undo leave one active identity',()=>{
 const d=revise(base,[lab],base.start)
 const a=[d.sessions[0]]
 const once=move(a,a[0],{date:'2027-01-05'})
 const twice=move(once,a[0],{date:'2027-01-06'})
 const again=move(twice,twice[1],{date:'2027-01-07'})
 expect(again).toHaveLength(2)
 expect(again[1].id).toBe(once[1].id)
 expect(again[0].to).toBe('2027-01-07')
 const cancelled=[again[0],{...again[1],status:'Cancelled'}]
 expect(stats(cancelled,{}).pending).toBe(0)
 expect(stats(again,{}).pending).toBe(1)
 expect(again[1].status).toBe('')
 const unresolved=move(again,again[1],{date:''})
 expect(unresolved).toHaveLength(1)
 expect(unresolved[0].to).toBe('')
 expect(move(unresolved,unresolved[0],{date:'2027-01-13'})[1].id).toBe(again[1].id)
 expect(once[1].date).toBe('2027-01-05')
 const decided=[again[0],{...again[1],status:'Present'}]
 expect(()=>move(decided,a[0],{date:'2027-01-22'})).toThrow(/decision/)
})
test('whole-unit labs, thresholds and exact recovery use consecutive sessions',()=>{
 const d={periods:true}
 expect(path({attended:9,total:11},75,[lab],d)).toEqual({safe:0,recover:0})
 expect(path({attended:9,total:13},75,[lab],d).recover).toBe(1)
 expect(path({attended:9,total:13},75,[{units:1},{units:2}],d).recover).toBe(2)
 expect(path({attended:9,total:13},75,[{units:1}],d).recover).toBe('Impossible')
 expect(path({attended:9,total:11},75,[{units:1},lab],d).safe).toBe(1)
 expect(path({attended:9,total:11},80,[{units:1},lab],d).safe).toBe(0)
})
test('bulk attendance never marks a future or decided slot, future OD excluded until conducted',()=>{
 const asOf={date:base.start,time:'12:00'}
 const d=revise(base,[lab],base.start),a=d.sessions
 a[1].status='OD';a[1].od='Approved'
 expect(stats(a,d,false,asOf).pct).toBeNull()
 const marked=bulkDecision(a,base.start,base.start,'12:00','Present')
 expect(marked.map(s=>s.status)).toEqual(['Present','OD','','',''])
 expect(bulkDecision(marked,base.start,base.start,'12:30','Cancelled')).toEqual(marked)
 expect(bulkDecision(a,base.start,base.start,'11:59','Present')).toEqual(a)
 expect(clock(Date.parse('2027-01-03T18:29Z'))).toBe('23:59')
 expect(clock(Date.parse('2027-01-03T18:30Z'))).toBe('00:00')
})
test('OD time windows, trip forecast and reversal',()=>{
 const d=revise(base,[lab],base.start),a=d.sessions
 const now={date:base.start,time:'12:00'}
 a[0].status='Present';a[1].status='OD';a[1].od='Requested'
 const range={from:a[1].date,through:a[2].date,start:'12:00',end:'10:00'}
 expect(a.filter(s=>selectedAt(s,range))).toEqual([a[2]])
 const miss=new Set([a[2].id])
 expect(endForecast(a,d,now,75,miss)).toMatchObject({first:a[1].date+' 09:00',pct:60})
 expect(endForecast(a,d,now,75,miss,true)).toMatchObject({first:a[2].date+' 09:00',pct:80})
 a[1].od='Approved';expect(stats(a,d,true,now).total).toBe(1)
 a[1].od='Rejected';expect(stats(a,d,false,{...now,date:a[1].date}).pct).toBe(50)
 expect(overlap(a[0],{...a[0],id:'other'})).toBe(true)
})
test('alias, metadata, breaks, anchor and alternating weeks',()=>{
 const parsed=parse('Mon 09:00-11:00 A1 lecturer=Dr Smith section=A room=Room 2 batch=B cycle=A units=2\nTue 09:00-10:00 Free\n???',base.courses)
 expect(parsed[0]).toMatchObject({code:'LAB',lecturer:'Dr Smith',section:'A',room:'Room 2',batch:'B',cycle:'A',units:2})
 expect(parsed[1].type).toBe('Break')
 expect(parsed[2].weekday).toBe('')
 const schedule=revise(base,parsed.slice(0,2),base.start)
 expect(schedule.sessions.map(x=>x.date)).toEqual(['2027-01-04','2027-01-18','2027-02-01'])
 expect(days[1]).toBe('Mon')
})
test('deskew estimates tilted rules and rejects empty input',()=>{
 const data=new Uint8ClampedArray(400*240*4).fill(255)
 expect(skew(data,400,240)).toBe(0)
 for(const first of [25,75,125,175])for(let x=0;x<400;x++){
 const y=first+Math.round(x*Math.tan(Math.PI/36))
 data.fill(0,4*(400*y+x),4*(400*y+x+1))
 }
 expect(skew(data,400,240)).toBe(5)
})
