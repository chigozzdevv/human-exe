import assert from 'node:assert/strict'
import { test } from 'node:test'
import { interpret,reply } from '#assistant'
import { library,resolve } from '#events'
import { session,type Body } from '#player'
import type { Observation } from '../../src/simulation/activity.ts'
import { followRequest } from '../../src/assistant/follow.ts'
import { outflow,passageAt,transitAt } from '../../src/player/transit.ts'
import { destinations,replayRange,stops } from '../../src/player/replay.ts'

function open(id:string,selection=0,body:Body='female'){
  const {plan}=interpret(id,body,selection)
  assert.ok(plan)
  return session(resolve(id,selection),plan)
}

test('shared substance names preserve a selected route and require a choice before a new run',()=>{
  for(const [id,entry] of library){
    const name=entry.substance
    if(!name)continue
    const request='Could you follow the '+name+' through my body?'
    const first=interpret(request,'female')
    assert.equal(first.plan,undefined)
    assert.ok(first.error?.includes(entry.name),id)
    for(const i of entry.tracks.keys()){
      const p=open(id,i,'male')
      p.seek(p.cut.seconds*.29)
      const now=p.clock.film
      assert.match(reply(p,request,0),/^Following /,id)
      assert.equal(p.clock.film,now)
      assert.equal(p.event.id,id)
      assert.equal(p.event.selection,i)
    }
  }
})

function checkArrival(sample:Observation,label:string){
  const visit=sample.visit??sample.medicine
  if(!visit||sample.axis)return
  const path=transitAt(visit,sample.exposure?.spec.route)
  if(!path||path.weight<.18)return
  assert.ok(!path.entry||path.entry.progress===1,label+' is still on the way to the heart')
  if(visit.site==='vein'||visit.site==='binding'||visit.site==='pressure')return
  if(visit.site==='artery')assert.ok(path.t>=outflow,label)
  else assert.equal(passageAt(path.t).place,visit.site,label+' is still in transit')
}

test('arrival pauses in the tissue before its molecular sequence at any playback emphasis',t=>{
  let checked=0
  for(const [id,entry] of library)for(const selection of entry.tracks.keys()){
    const event=resolve(id,selection),depiction=event.depiction
    if(!depiction)continue
    for(const body of ['female','male'] as const){
      const basic=open(id,selection,body)
      const plan=interpret('Follow '+id+' through my body, slow down at the molecular level',body,selection).plan!
      const focused=session(event,plan)
      for(const [key,[start,end]] of Object.entries(depiction.clips??{})){
        if(!/^molecule\d*$/.test(key))continue
        for(const phase of [start,end]){
          basic.seek(phase*basic.cut.seconds)
          checkArrival(depiction.sample(basic.current()),[id,selection,body,key,phase].join('/'))
        }
      }
      for(const key of new Set(stops(event,basic.cut,body).map(s=>s.id))){
        if(/^molecule\d*$/.test(key))continue
        const compare=destinations(event,focused.cut,key,body,'to')
        for(const [i,arrival] of destinations(event,basic.cut,key,body,'to').entries()){
          const label=[id,selection,body,key,i].join('/')
          basic.seek(arrival.end)
          focused.seek(compare[i].end)
          const frame=basic.current()
          const sample:Observation=depiction.sample(frame)
          assert.ok((sample.molecular?.weight??0)<.5,label)
          checkArrival(sample,label)
          assert.ok(Math.abs(frame.source-focused.current().source)<1e-6,label)
          const visit=sample.visit??sample.medicine
          if(visit&&depiction.stops?.some(s=>s.id===key))assert.equal(visit.site,key,label)
          checked++
        }
      }
    }
  }
  t.diagnostic(checked+' arrivals')
})

test('follow can reach successive visits to one organ and restore each saved stop',()=>{
  for(const body of ['female','male'] as const)for(const [id,site] of [['naloxone','lungs'],['epinephrine','heart']]){
    const p=open(id,0,body)
    const visits=stops(p.event,p.cut,body).filter(s=>s.id===site)
    assert.ok(visits.length>1)
    for(const target of visits){
      assert.match(reply(p,'Follow it to the '+site,0),/^Following /)
      const saved=p.snapshot()
      assert.deepEqual(session(p.event,saved.plan,saved).snapshot(),saved)
      p.clock.tick(100000)
      assert.ok(p.clock.film>target.start&&p.clock.film<target.end)
      assert.equal(p.event.depiction!.sample(p.current()).medicine!.site,site)
    }
    assert.match(reply(p,'Follow it to the '+site,0),/has passed/)
  }
})

test('a revised route restores the organ visit closest in source time',()=>{
  for(const body of ['female','male'] as const)for(const [id,site] of [['naloxone','lungs'],['epinephrine','heart']]){
    const event=resolve(id,0)
    const plan=interpret(id,body).plan!
    const before=session(event.previous!(),plan)
    for(const _ of stops(before.event,before.cut,body).filter(s=>s.id===site)){
      assert.match(reply(before,'Follow it to the '+site,0),/^Following /)
      before.clock.tick(100000)
      const after=session(event,plan,before.snapshot())
      const target=before.current().source
      const error=Math.abs(after.current().source-target)
      for(const {end} of destinations(event,after.cut,site,body,'to'))
        assert.ok(error<=Math.abs(after.cut.frame(end).minutes-target)+1e-6)
      const saved=after.snapshot()
      assert.equal(saved.position.clip!.end,after.clock.film)
      assert.deepEqual(session(event,plan,saved).snapshot(),saved)
    }
  }
})

test('directed arrival cues reach the named organ, cell or interaction on either reference',()=>{
  for(const event of library.values())for(const body of ['female','male'] as const){
    const p=open(event.id,0,body)
    const journey=p.event.journey
    if(!journey?.arrivals)continue
    for(const [key,[id,phase]] of Object.entries(journey.arrivals)){
      const shot=p.cut.intervals.find(s=>s.id===id)!
      const end=replayRange(p.event,p.cut,key,body,'to')!.end
      assert.equal(end,shot.start+(shot.end-shot.start)*phase,key)
      p.seek(end)
      if(['liver','brain','kidney','receptor','cell','micrograph','capillary','barrier','sinusoid'].includes(key))
        assert.equal(journey.place!(p.current()),key)
    }
  }
})

test('follow resumes every preparation at the selected instant and can restore the previous framing',()=>{
  let runs=0
  for(const [id,entry] of library)for(const body of ['female','male'] as const){
    for(const term of [entry.name,id]){
      const plan=interpret('Follow '+term+' through my body in 24 seconds',body).plan
      assert.equal(plan?.event,id,term)
      assert.equal(plan?.seconds,24,term)
    }
    for(const selection of entry.tracks.keys()){
      const p=open(id,selection,body)
      const route=stops(p.event,p.cut,body)
      const key=[id,body,selection].join('/')
      const next=route.find(s=>s.start>.000001)
      assert.ok(next,key)
      assert.equal(reply(p,'Where does it go next?',0),'The next view is '+next.label+'.',key)
      assert.equal(p.marked,false)
      p.seek(next.start*.7)
      p.orbit(.5,-.21,3.1,.183,.195)
      p.chart(true)
      p.clock.speed(2)
      const before=p.snapshot()
      assert.match(reply(p,'Show me what happens next',20),/^Following /,key)
      const tracked=p.current()
      assert.equal(tracked.film,before.position.film,key)
      assert.equal(tracked.rate,2,key)
      assert.equal(tracked.chart,false,key)
      assert.deepEqual(tracked.pose,{pitch:0,yaw:0,zoom:1},key)
      assert.equal(tracked.clip?.chapter,next.id,key)
      assert.ok(tracked.clip!.end>next.start&&tracked.clip!.end<next.end,key)
      const saved=p.snapshot()
      const restored=session(p.event,saved.plan,saved)
      assert.deepEqual(restored.snapshot(),saved,key)
      p.clock.tick(100000)
      assert.equal(p.clock.film,tracked.clip!.end,key)
      assert.equal(p.clock.playing,false,key)
      assert.match(reply(p,'Follow it from here at half speed',100010),/^Following /,key)
      assert.equal(p.current().clip,null,key)
      assert.equal(p.current().body,body,key)
      assert.equal(p.current().rate,.5,key)
      p.clock.tick(100030)
      assert.ok(Math.abs(p.clock.film-tracked.clip!.end-.01)<1e-8,key)
      reply(p,'Go back',100040)
      assert.deepEqual(p.snapshot(),before,key)
      runs++
    }
  }
  assert.equal(runs,292)
})

test('a named destination keeps the intervening route, existing preparation and supported scope',()=>{
  const p=open('paracetamol',1,'male')
  p.seek(.27)
  const first=p.current()
  const kidney=stops(p.event,p.cut,'male').find(s=>s.id==='kidney')!
  assert.match(reply(p,'Follow acetaminophen from here to the kidneys',34),/^Following /)
  assert.equal(p.current().film,first.film)
  assert.equal(p.current().run,first.run)
  assert.ok(p.current().clip!.end>kidney.start)
  p.clock.tick(1000)
  assert.ok(p.clock.film<kidney.start)
  p.clock.tick(90000)
  const arrived=p.current()
  assert.ok(arrived.film<kidney.end)
  assert.match(reply(p,'Follow it through the stomach',92000),/has passed/)
  assert.match(reply(p,'Follow it to the brain',93000),/outside/)
  assert.deepEqual(p.current(),arrived)
  assert.equal(followRequest(p.event,'Follow caffeine through the body'),undefined)
  assert.equal(followRequest(p.event,'Follow the heart'),undefined)
  assert.match(reply(p,'Follow it from the arm to the kidney',94000),/^Replaying /)
  assert.equal(p.current().clip?.chapter,'arm-to-kidney')
  assert.equal(interpret('Follow caffeine and paracetamol through the body','male').plan,undefined)
})

test('following can leave an isolated sample and respects the end of a shortened edit',()=>{
  const cut=session(resolve('coffee',0),interpret('coffee 60 min','male').plan!)
  assert.match(reply(cut,'Follow it to the liver',0),/outside/)
  assert.equal(cut.marked,false)
  assert.equal(followRequest(cut.event,'Follow coffee through my body in 27 seconds'),undefined)
  const p=open('coffee')
  p.seek(4.4)
  const before=p.current()
  reply(p,'Show me a sample in plasma',0)
  assert.ok(p.current().volume)
  assert.match(reply(p,'Follow caffeine through the bloodstream',100),/^Following /)
  assert.equal(p.current().volume,undefined)
  assert.equal(p.current().film,before.film)
  assert.equal(p.current().clip?.end,p.cut.intervals.find(s=>s.id==='blood')!.end)
  const saved=p.snapshot()
  assert.throws(()=>session(p.event,saved.plan,{...saved,position:{...saved.position,clip:{...saved.position.clip!,end:p.cut.seconds}}}))
  p.restore()
  assert.deepEqual(p.current(),before)
  p.seek(p.cut.seconds)
  assert.match(reply(p,'Keep following it',110),/ended/)
  assert.equal(p.clock.playing,false)
  reply(p,'Follow it from the start',120)
  assert.equal(p.clock.playing,true)
  assert.equal(p.clock.film,0)
})

test('named endpoints use the intervening views on each body and leave unavailable spans untouched',()=>{
  for(const body of ['female','male'] as const){
    for(const [term,from,to,first,last] of [
      ['paracetamol','stomach','kidneys','stomach','kidney'],
      ['alcohol','stomach','brain','stomach','brain'],
      ['salbutamol','mouth','alveoli','mouth','alveolus'],
      ['exercise','lungs','working muscle','lungs','muscle'],
      ['coffee','stomach','brain','stomach','brain'],
    ]){
      const request='Follow '+term+' from the '+from+' to the '+to+' at half speed'
      const {plan,follow}=interpret(request,body)
      assert.ok(plan&&follow,request)
      const p=session(resolve(plan.event,plan.selection),plan)
      const original=p.snapshot()
      assert.match(reply(p,follow,0),/^Following /,request)
      const start=replayRange(p.event,p.cut,first,body)!
      const destination=replayRange(p.event,p.cut,last,body)!
      const clip=p.current().clip!
      assert.equal(clip.chapter,last)
      assert.equal(p.clock.film,start.start)
      assert.equal(p.clock.rate,.5)
      assert.ok(clip.end>destination.start&&clip.end<destination.end)
      p.clock.tick(100000)
      assert.equal(p.clock.film,clip.end)
      reply(p,'Go back',101000)
      assert.deepEqual(p.snapshot(),original)
      assert.match(reply(p,'Trace it from the '+to+' to the '+from,101010),/order/)
      assert.match(reply(p,'Follow it from a missing place to the '+to,101020),/outside/)
      assert.deepEqual(p.snapshot(),original)
      assert.equal(p.marked,false)
    }
    const p=open('paracetamol',1,body)
    reply(p,'Follow it from the liver through the bladder',0)
    assert.equal(p.current().clip?.end,replayRange(p.event,p.cut,'bladder',body)?.end)
    assert.equal(p.event.selection,1)
    assert.equal(interpret('Follow caffeine and aspirin to the liver',body).plan,undefined)
    const {plan,follow}=interpret('Follow coffee to the brain',body)
    assert.ok(plan&&follow)
    const q=session(resolve(plan.event),plan)
    reply(q,follow,0)
    assert.equal(q.clock.film,0)
    assert.equal(q.current().clip?.chapter,'brain')
  }
})
