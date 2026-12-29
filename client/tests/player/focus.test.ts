import assert from 'node:assert/strict'
import { test } from 'node:test'
import { interpret,reply } from '#assistant'
import { library,resolve } from '#events'
import { session } from '#player'
import { replayChapters,replayRange } from '../../src/player/replay.ts'

test('a molecular focus lengthens the selected view on every preparation and keeps the same source clock',t=>{
  let runs=0,clips=0
  for(const [id,entry] of library)for(const i of entry.tracks.keys())for(const body of ['female','male'] as const){
    const event=resolve(id,i)
    const label=[id,i,body].join('/')
    const query='Follow '+id+' through my body in 30 seconds'
    const plain=interpret(query,body,i).plan
    const focused=interpret(query+', slow down at the molecular level',body,i).plan
    assert(plain&&focused?.focus,label)
    const player=session(event,focused)
    const normal=event.direct(plain),edited=player.cut
    assert.equal(edited.seconds,30,label)
    assert.equal(edited.horizon,normal.horizon,label)
    const old=replayRange(event,normal,focused.focus,body)!
    const now=replayRange(event,edited,focused.focus,body)!
    assert(now.end-now.start>old.end-old.start,label)
    player.seek((now.start+now.end)/2)
    const middle=player.current()
    if(event.depiction)assert(event.depiction.sample(middle).molecular?.chapter,label)
    else assert.equal(middle.view,focused.focus,label)
    if(event.track){
      for(const chapter of replayChapters(event,normal,body)){
        const a=replayRange(event,normal,chapter,body)!
        const b=replayRange(event,edited,chapter,body)!
        for(const end of ['start','end'] as const){
          const from=normal.frame(a[end]).minutes,to=edited.frame(b[end]).minutes
          assert(Math.abs(to-from)<1e-7,label+' '+chapter+' '+end)
        }
        clips++
      }
      for(const stamp of player.current().run.time!){
        assert.equal(edited.frame(edited.seek(stamp)).minutes,stamp,label)
      }
    }
    const before=player.snapshot()
    player.replay(focused.focus,.5,0)
    const saved=player.snapshot()
    const copy=session(event,focused,saved)
    assert.deepEqual(copy.snapshot(),saved,label)
    assert.equal(copy.current().clip?.end,now.end,label)
    reply(copy,'Go back',50)
    assert.deepEqual(copy.snapshot(),before,label)
    runs++
  }
  t.diagnostic(runs+' runs and '+clips+' replay ranges')
})

test('requested anatomical slowdowns respect the actual route and selected body',()=>{
  for(const [prompt,key] of [
    ['Show me what happens after drinking coffee. Slow down at the stomach','stomach'],
    ['Follow paracetamol from the stomach to the kidneys in 28s, slow down at the liver','liver'],
    ['Follow alcohol in 24 seconds, slow down when it reaches the brain','brain'],
    ['Exercise in 30s, focus on the working muscle','muscle'],
    ['Rice in thirty seconds, slow down at the intestinal villi','absorption'],
    ['Salbutamol in 30s, slow down at the airways','airway'],
  ]){
    const result=interpret(prompt,'female')
    assert.equal(result.plan?.focus,key,prompt)
    if(result.follow){
      const plan=result.plan!
      const p=session(resolve(plan.event,plan.selection),plan)
      assert.match(reply(p,result.follow,0),/^Following/)
      assert.equal(p.clock.film,replayRange(p.event,p.cut,'stomach','female')?.start)
      assert.equal(p.current().clip?.chapter,'kidney')
    }
  }
  const other='Follow testosterone through the body, slow down at the prostate'
  assert.equal(interpret(other,'male').plan?.focus,'prostate')
  assert.equal(interpret(other,'female').plan,undefined)
  for(const phrase of ['rice focus on the kidneys','exercise slow down at the stomach','rice focus on liver and heart']){
    assert.equal(interpret(phrase,'male').plan,undefined)
  }
  const plan=interpret('exercise','female').plan!
  assert.throws(()=>session(resolve(plan.event),{...plan,focus:'stomach'}),/outside this run/)
})
