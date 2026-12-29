import assert from 'node:assert/strict'
import { test } from 'node:test'
import { interpret,reply } from '#assistant'
import { library,resolve } from '#events'
import { session,type Body } from '#player'
import { followRequest } from '../../src/assistant/follow.ts'
import { stops } from '../../src/player/replay.ts'

function open(id:string,selection=0,body:Body='female'){
  const {plan}=interpret(id,body,selection)
  assert.ok(plan)
  return session(resolve(id,selection),plan)
}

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
  assert.equal(followRequest(p.event,'Follow it from the arm to the kidney'),undefined)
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
