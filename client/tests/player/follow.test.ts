import assert from 'node:assert/strict'
import { test } from 'node:test'
import { planFor, execute } from '#assistant'
import { library,resolve } from '#events'
import { session,type Body } from '#player'
import type { Observation } from '../../src/simulation/activity.ts'
import { validate } from '../../src/assistant/validate.ts'
import { context } from '#assistant'
import { outflow,passageAt,transitAt } from '../../src/player/transit.ts'
import { destinations,replayRange,stops } from '../../src/player/replay.ts'

function open(id:string,selection=0,body:Body='female'){
  const plan = planFor({ event: id, selection }, body)
  assert.ok(plan)
  return session(resolve(id,selection),plan)
}

test('following a shared substance keeps the selected preparation',()=>{
  for(const [id,entry] of library){
    if(!entry.substance)continue
    for(const i of entry.tracks.keys()){
      const p=open(id,i,'male')
      p.seek(p.cut.seconds*.29)
      const now=p.clock.film
      assert.match(execute(p, { op: 'follow' }, 0),/^Following /,id)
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
      const plan=planFor({ event: id, focus: 'molecule', selection }, body)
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
      assert.match(execute(p, { op: 'follow', target: site }, 0),/^Following /)
      const saved=p.snapshot()
      assert.deepEqual(session(p.event,saved.plan,saved).snapshot(),saved)
      p.clock.tick(100000)
      assert.ok(p.clock.film>target.start&&p.clock.film<target.end)
      assert.equal(p.event.depiction!.sample(p.current()).medicine!.site,site)
    }
    assert.throws(()=>execute(p, { op: 'follow', target: site }, 0),/has passed/)
  }
})

test('a revised route restores the organ visit closest in source time',()=>{
  for(const body of ['female','male'] as const)for(const [id,site] of [['naloxone','lungs'],['epinephrine','heart']]){
    const event=resolve(id,0)
    const plan=planFor({ event: id }, body)
    const before=session(event.previous!(),plan)
    for(const _ of stops(before.event,before.cut,body).filter(s=>s.id===site)){
      assert.match(execute(before, { op: 'follow', target: site }, 0),/^Following /)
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
    const plan=planFor({ event: id, seconds: 24 }, body)
    assert.equal(plan.event,id)
    assert.equal(plan.seconds,24)
    for(const selection of entry.tracks.keys()){
      const p=open(id,selection,body)
      const route=stops(p.event,p.cut,body)
      const key=[id,body,selection].join('/')
      const next=route.find(s=>s.start>.000001)
      assert.ok(next,key)
      assert.equal(execute(p, { op: 'next' }, 0),'The next view is '+next.label+'.',key)
      assert.equal(p.marked,false)
      p.seek(next.start*.7)
      p.orbit(.5,-.21,3.1,.183,.195)
      p.chart(true)
      p.clock.speed(2)
      const before=p.snapshot()
      assert.match(execute(p, { op: 'advance' }, 20),/^Following /,key)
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
      assert.match(execute(p, { op: 'follow', rate: .5 }, 100010),/^Following /,key)
      assert.equal(p.current().clip,null,key)
      assert.equal(p.current().body,body,key)
      assert.equal(p.current().rate,.5,key)
      p.clock.tick(100030)
      assert.ok(Math.abs(p.clock.film-tracked.clip!.end-.01)<1e-8,key)
      execute(p, { op: 'restore' }, 100040)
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
  assert.match(execute(p, { op: 'follow', target: 'kidney' }, 34),/^Following /)
  assert.equal(p.current().film,first.film)
  assert.equal(p.current().run,first.run)
  assert.ok(p.current().clip!.end>kidney.start)
  p.clock.tick(1000)
  assert.ok(p.clock.film<kidney.start)
  p.clock.tick(90000)
  const arrived=p.current()
  assert.ok(arrived.film<kidney.end)
  assert.throws(()=>execute(p, { op: 'follow', target: 'stomach', through: true }, 92000),/has passed/)
  assert.throws(()=>execute(p, { op: 'follow', target: 'brain' }, 93000),/outside/)
  assert.deepEqual(p.current(),arrived)
  assert.equal(validate({op:'follow',event:'coffee'},'male',context(p)),false)
  assert.match(execute(p, { op: 'replay', target: 'arm-to-kidney', rate: .5 }, 94000),/^Replaying /)
  assert.equal(p.current().clip?.chapter,'arm-to-kidney')
  assert.equal(validate({op:'start', event:'coffee+paracetamol'},'male'),false)
})

test('following can leave an isolated sample and respects the end of a shortened edit',()=>{
  const cut=session(resolve('coffee',0),planFor({ event: 'coffee', minutes: 60 }, 'male'))
  assert.throws(()=>execute(cut, { op: 'follow', target: 'liver' }, 0),/outside/)
  assert.equal(cut.marked,false)
  assert.equal(validate({op:'follow',seconds:27},'male',context(cut)),false)
  const p=open('coffee')
  p.seek(4.4)
  const before=p.current()
  execute(p, { op: 'sample', target: 'plasma' }, 0)
  assert.ok(p.current().volume)
  assert.match(execute(p, { op: 'follow', target: 'blood', through: true }, 100),/^Following /)
  assert.equal(p.current().volume,undefined)
  assert.equal(p.current().film,before.film)
  assert.equal(p.current().clip?.end,p.cut.intervals.find(s=>s.id==='blood')!.end)
  const saved=p.snapshot()
  assert.throws(()=>session(p.event,saved.plan,{...saved,position:{...saved.position,clip:{...saved.position.clip!,end:p.cut.seconds}}}))
  p.restore()
  assert.deepEqual(p.current(),before)
  p.seek(p.cut.seconds)
  assert.throws(()=>execute(p, { op: 'follow' }, 110),/ended/)
  assert.equal(p.clock.playing,false)
  execute(p, { op: 'replay', target: 'run' }, 120)
  assert.equal(p.clock.playing,true)
  assert.equal(p.clock.film,0)
})

test('named endpoints use the intervening views on each body and leave unavailable spans untouched',()=>{
  for(const body of ['female','male'] as const){
    for(const [event,first,last] of [
      ['paracetamol','stomach','kidney'], ['ethanol','stomach','brain'],
      ['salbutamol','mouth','alveolus'], ['exercise','lungs','muscle'], ['coffee','stomach','brain'],
    ]){
      const plan=planFor({event},body)
      const p=session(resolve(event,plan.selection),plan)
      const original=p.snapshot()
      assert.match(execute(p, {op:'follow',from:first,target:last,rate:.5}, 0),/^Following /,event)
      const start=replayRange(p.event,p.cut,first,body)!
      const destination=replayRange(p.event,p.cut,last,body)!
      const clip=p.current().clip!
      assert.equal(clip.chapter,last)
      assert.equal(p.clock.film,start.start)
      assert.equal(p.clock.rate,.5)
      assert.ok(clip.end>destination.start&&clip.end<destination.end)
      p.clock.tick(100000)
      assert.equal(p.clock.film,clip.end)
      execute(p, { op: 'restore' }, 101000)
      assert.deepEqual(p.snapshot(),original)
      assert.throws(()=>execute(p, { op: 'follow', from: last, target: first }, 101010),/order/)
      assert.throws(()=>execute(p, { op: 'follow', from: 'missing', target: last }, 101020),/order/)
      assert.deepEqual(p.snapshot(),original)
      assert.equal(p.marked,false)
    }
    const p=open('paracetamol',1,body)
    execute(p, { op: 'follow', from: 'liver', target: 'bladder', through: true }, 0)
    assert.equal(p.current().clip?.end,replayRange(p.event,p.cut,'bladder',body)?.end)
    assert.equal(p.event.selection,1)
    const q=open('coffee',0,body)
    execute(q, {op:'follow',target:'brain'}, 0)
    assert.equal(q.clock.film,0)
    assert.equal(q.current().clip?.chapter,'brain')
  }
})
