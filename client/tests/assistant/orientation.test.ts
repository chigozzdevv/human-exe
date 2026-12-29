import assert from 'node:assert/strict'
import test from 'node:test'
import { planFor, execute } from '#assistant'
import { orientation } from '../../src/assistant/orientation.ts'
import { library,resolve } from '#events'
import { session,type Body } from '#player'

function open(id:string,body:Body='female',seq=0){
  return session(resolve(id,seq),planFor({ event: id, selection: seq }, body))
}

test('asking where the camera is reads the current host and leaves every run intact',()=>{
  let count=0,views=0
  for(const [id,entry] of library)for(const seq of entry.tracks.keys())for(const body of ['female','male'] as const){
    const p=open(id,body,seq)
    const windows=Object.entries(p.event.depiction?.clips??{}).filter(([key])=>/^molecule\d*$/.test(key))
    const points=[0,.072,.259,.49,.721,.964,1,...windows.map(([,range])=>.5*(range[0]+range[1]))]
    for(const u of points){
      p.seek(u*p.cut.seconds)
      const frame=p.current(),state=p.event.depiction?.sample(frame)
      const before=p.snapshot()
      const answer=execute(p, { op: 'position' }, 0)
      assert.equal(answer,execute(p, { op: 'position' }, 0))
      assert.doesNotMatch(answer,/undefined|NaN|Infinity|Ask for the current value|[0-9]e-\d+ (s|min|h)\b/,id)
      assert.ok(answer.length>6,id)
      const m=state?.molecular
      if(m&&m.weight>.5){
        assert.ok(answer.includes(m.script.section),id+' '+answer)
        views++
      }
      if(p.event.journey)assert.ok(answer.includes(p.event.journey.cue(frame)),id)
      assert.deepEqual(p.snapshot(),before,id)
    }
    count++
  }
  assert.equal(count,292)
  assert.ok(views>=500)
})

test('the same colour can denote a tracer in blood or an atom at higher magnification',()=>{
  const p=open('coffee')
  p.inspect('blood')
  assert.match(execute(p, { op: 'markers' }, 0),/Gold tracks caffeine/)
  p.inspect('receptor')
  assert.match(execute(p, { op: 'colors' }, 0),/oxygen/i)
  assert.doesNotMatch(execute(p, { op: 'markers' }, 0),/Gold tracks caffeine/)
  p.restore()
  const meal=open('rice')
  meal.inspect('portal')
  assert.match(execute(meal, { op: 'markers' }, 0),/carbohydrate and protein/)
  const drink=open('ethanol','male')
  drink.inspect('barrier')
  assert.match(execute(drink, { op: 'redCells' }, 0),/red blood cells/)
  assert.match(execute(drink, { op: 'colors' }, 0),/acetaldehyde/i)
})

test('a request for molecular detail follows the current organ and preserves the exact bookmark',()=>{
  for(const body of ['female','male'] as const){
    const p=open('paracetamol',body)
    const d=p.event.depiction!
    const [a,b]=d.clips!.protein6
    p.seek(.5*(a+b)*p.cut.seconds)
    const before=p.snapshot()
    for(const op of ['molecular', 'protein', 'atoms'] as const){
      execute(p, { op }, 0)
      const step=d.sample(p.current()).molecular!
      assert.equal(step.host,'tubule')
      assert.equal(step.id,'conjugate-efflux')
      execute(p, { op: 'restore' }, 0)
      assert.deepEqual(p.snapshot(),before)
    }
    execute(p, { op: 'replayMolecular', rate: .5 }, 0)
    assert.equal(p.current().clip?.chapter,'molecule2')
    execute(p, { op: 'restore' }, 0)
    p.seek(0)
    p.inspect('kidney')
    execute(p, { op: 'molecular' }, 0)
    assert.equal(d.sample(p.current()).molecular?.host,'tubule')
    const drink=open('coffee',body)
    drink.inspect('hepatocyte')
    execute(drink, { op: 'molecular' }, 0)
    assert.equal(drink.current().view,'cyp')
    execute(drink, { op: 'replayMolecular' }, 0)
    assert.equal(drink.current().clip?.chapter,'transformation')
  }
})

test('a standalone sample keeps its own identity and returns to the same location',()=>{
  const p=open('paracetamol')
  p.seek(8)
  const before=execute(p, { op: 'position' }, 0)
  execute(p, { op: 'single' }, 0)
  const title=execute(p, { op: 'position' }, 0)
  assert.match(title,/representative structure/)
  assert.equal(execute(p, { op: 'position' }, 0),title)
  execute(p, { op: 'restore' }, 0)
  assert.equal(execute(p, { op: 'position' }, 0),before)
})

test('marker explanations follow the active exchange site even if its caption changes', () => {
  const player=open('breath')
  player.inspect('alveolus')
  const frame=player.current()
  const inLung=player.event.depiction!.sample(frame)
  assert.ok(inLung.alveolar)
  assert.match(orientation('markers',player.event,frame,{...inLung,cue:'Respiration'})!, /air sac wall/)
  assert.doesNotMatch(orientation('markers',player.event,frame,{...inLung,cue:'Alveolus',alveolar:false,detail:'Airway'})!, /air sac wall/)
})
