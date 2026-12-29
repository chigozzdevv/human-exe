import assert from 'node:assert/strict'
import { test } from 'node:test'
import { planFor, execute } from '#assistant'
import { library,resolve } from '#events'
import { session } from '#player'
import { replayChapters,replayRange } from '../../src/player/replay.ts'

test('a molecular focus lengthens the selected view on every preparation and keeps the same source clock',t=>{
  let runs=0,clips=0
  for(const [id,entry] of library)for(const i of entry.tracks.keys())for(const body of ['female','male'] as const){
    const event=resolve(id,i)
    const label=[id,i,body].join('/')
    const plain=planFor({ event: id, selection: i }, body)
    const focused=planFor({ event: id, focus: event.journey ? 'receptor' : 'molecule', selection: i }, body)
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
    execute(copy, { op: 'restore' }, 50)
    assert.deepEqual(copy.snapshot(),before,label)
    runs++
  }
  t.diagnostic(runs+' runs and '+clips+' replay ranges')
})

test('requested anatomical slowdowns respect the actual route and selected body',()=>{
  for(const [event,focus] of [
    ['coffee','stomach'], ['paracetamol','liver'], ['ethanol','brain'],
    ['exercise','muscle'], ['rice','absorption'], ['salbutamol','airway'],
  ]){
    const plan=planFor({event,focus},'female')
    assert.equal(plan.focus,focus,event)
  }
  const start=planFor({event:'paracetamol',seconds:28,focus:'liver'},'female')
  const p=session(resolve(start.event,start.selection),start)
  assert.match(execute(p, { op: 'follow',from:'stomach',target:'kidney' }, 0),/^Following/)
  assert.equal(p.clock.film,replayRange(p.event,p.cut,'stomach','female')?.start)
  assert.equal(p.current().clip?.chapter,'kidney')
  const other={event:'testosterone',focus:'prostate'}
  assert.equal(planFor(other,'male').focus,'prostate')
  assert.throws(()=>planFor(other,'female'))
  for(const [event,focus] of [['rice','kidney'],['exercise','stomach'],['rice','liver and heart']]){
    assert.throws(()=>planFor({event,focus},'male'))
  }
  const plan=planFor({ event: 'exercise' }, 'female')
  assert.throws(()=>session(resolve(plan.event),{...plan,focus:'stomach'}),/outside this run/)
})
