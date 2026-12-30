import { test } from 'node:test'
import assert from 'node:assert/strict'
import { directed } from '#events'
import { session } from '#player'
import { planFor, execute } from '#assistant'
import { drinkModel } from '../../../src/simulation/drink/model.ts'
import { swallow,oral,settings } from '../../../src/simulation/oral.ts'
import { networkRevision,solve,stride } from '../../../src/simulation/kinetics.ts'

const { drink, input } = drinkModel('caffeine')

const near=(x:number,y:number,tolerance=1e-8)=>assert.ok(Math.abs(x-y)<tolerance,x+' ≠ '+y)

test('all checkpoints conserve liquid and parent equivalents without duplicate products',()=>{
  for (const half of [3,5,8]) {
    const run=drink(half,1440)
    const data=solve(settings(input(half)))
    assert.equal(data.length,stride*4141)
    for(let i=0;i<data.length;i+=stride) {
      const at=data[i], b=run.at(at/60), {cup,throat,boluses}=swallow(input().serving,at)
      near((cup+throat)*240+b.liquid+b.emptiedMl,240)
      near(boluses.reduce((s,b)=>s+b.volume,0),throat*240)
      near(b.gut+b.systemic+b.products+b.pelvisParent+b.pelvisProduct+b.ureterParent+b.ureterProduct+b.bladder+b.outside,100)
      near(b.retained+b.pending+b.outside,100)
      near(b.converted,b.products+b.pelvisProduct+b.ureterProduct+b.bladderProduct+b.excretedProduct)
      const ratio=180.16/194.19
      near(b.primary*1000/194.19,b.primaryFormed)
      near(b.primaryFormed,(b.primaryMass+b.primaryUrine)*1000/180.16+b.primaryCleaved)
      near(b.converted,b.other+(b.primaryMass+b.primaryUrine)/ratio)
      assert.ok(b.primaryMass>=0 && b.primaryFormed>=b.primaryCleaved && b.primaryTissue<=b.primaryMass)
      assert.ok(b.primaryUrine>=b.primaryBladder+b.primaryVoided-1e-10)
      near(b.urinary,b.pelvisParent+b.ureterParent+b.bladderParent+b.excretedParent)
      near(b.blood+b.brain+b.liver+b.tubules+b.myocardium+b.renalTissue+b.lungTissue+
        b.bowelTissue+b.spleenTissue+b.pelvic+b.gonadal+b.bladderWall+b.peripheral,b.systemic)
      if(at<=5) near(b.systemic,0)
    }
    const before=run.at(359.999), after=run.at(360)
    near(before.bladder,after.outside,.001)
    near(after.bladder,0)
    assert.ok(after.outside>0)
  }
})

test('native and WebAssembly agree for the same default input, including peak and endpoint',()=>{
  const run=drink()
  near(run.at(480).systemic,33.15476183,1e-6)
  near(run.at(480).converted,66.41354931,1e-6)
  near(run.peak,1430/60)
  near(run.at(run.peak).plasma,2.73104241,1e-6)
  near(run.brainPeak!,directed('coffee').referencePeak)
  const next=oral({...input(),dose:80})
  near(next.at(10).blood,run.at(10).blood*.8)
  near(next.at(10).liquid,run.at(10).liquid)
  assert.throws(()=>run.at(-1))
  assert.throws(()=>oral({...input(),halfLife:-10}))
})

test('camera, reference, pause, playback speed, comparisons and replay cannot change the sampled physiology',()=>{
  const event=directed('coffee')
  const p=session(event,planFor({ event: 'coffee' }, 'female'))
  p.jump(38)
  const expected=event.journey.sample(p.current())
  p.reference('male')
  p.inspect('kidney')
  p.clock.speed(.5)
  p.compare(8)
  assert.deepEqual(event.journey.sample(p.current()),expected)
  p.restore()
  p.seek(19.2)
  const held=p.current()
  assert.match(execute(p, { op: 'replay', target: 'absorption', rate: .5 }, 0),/0.5×/)
  p.clock.tick(12000)
  p.restore()
  assert.deepEqual(p.current(),held)
  assert.match(execute(p, { op: 'clearance' }, 0),/equivalent/)
  assert.match(execute(p, { op: 'inspect', target: 'kidney' }, 0),/kidney filters .*mg\/min/)
  assert.equal(p.current().view,'kidney')
  p.restore()
  assert.deepEqual(p.current(),held)
})

test('the two drink definitions share transport, with a separate primary product in the same vessels',()=>{
  for (const event of ['coffee','energy-drink-caffeine']){
    const p=session(directed(event),planFor({ event }, 'female'))
    p.seek(30)
    assert.match(execute(p, { op: 'products' }, 0),/17.22 mg of paraxanthine/)
    assert.match(execute(p, { op: 'location', species: 'paraxanthine', target: 'bladder' }, 0),/0.66 mg of paraxanthine/)
    const b=p.current(),s=directed(event).journey.sample(b)
    near(b.values.primaryMass!,17.21853603,1e-6)
    const field=s.field!
    for(const [i,amount] of field.primary.entries())assert.ok(amount>0&&amount<=field.products[i])
    const retained=field.renal.reduce((v,a)=>v+a.pelvis.primary+a.ureter.primary,0)
    near(b.values.primaryUrine!,b.values.primaryBladder!+b.values.primaryVoided!+retained*180.16/194.19)
    p.signal('primaryMass')
    const saved=p.snapshot()
    assert.deepEqual(session(directed(event),saved.plan,saved).snapshot(),saved)
  }
})

test('pre-split substance checkpoints select their own solver and clock and reject edited inputs',()=>{
  const event=directed('coffee')
  const p=session(event,planFor({ event: 'coffee' }, 'male'))
  p.seek(30)
  const source='caffeine.oral.2.5.49.13.18.0.6.540.80.0.015.12.4.5.23.2.9.45.12.100.240.35.360.0.8'
  const saved={...p.snapshot(),source}
  const restored=session(event,saved.plan,saved)
  assert.deepEqual(restored.snapshot(),saved)
  near(restored.current().values.systemic!,31.812295010116483,1e-9)
  assert.throws(()=>restored.signal('primaryMass'))
  assert.throws(()=>session(event,saved.plan,{...saved,source:source.replace('.49.','.42.')}))
})

test('an earlier registration replays from its own lumen volumes on either reference',()=>{
  const event=directed('coffee')
  const source='caffeine.oral.3.94447ec9.5.42.13.18.0.6.1620.80.0.00745.12.4.5.23.2.9.45.12.3.0.8.3.1.0.09.1.194.19.180.16.100.240.35.360.0.8'
  for(const body of ['female','male'] as const){
    const run=session(event,planFor({ event: 'coffee' }, body))
    run.seek(30)
    assert.ok(run.snapshot().source.startsWith('caffeine.oral.4.'))
    const saved={...run.snapshot(),source}
    const restored=session(event,saved.plan,saved)
    assert.deepEqual(restored.snapshot(),saved)
    near(restored.current().values.systemic!,33.154762862914296,1e-9)
    near(restored.current().values.primaryMass!,17.218534609918574,1e-9)
    const altered={...saved,source:source.replace('94447ec9',networkRevision)}
    assert.throws(()=>session(event,saved.plan,altered),/Run or source has changed/)
  }
})

test('a saved transport run requires the same circulation and tissue inputs',()=>{
  const event=directed('coffee')
  const p=session(event,planFor({ event: 'coffee' }, 'female'))
  p.jump(28)
  p.inspect('brain')
  const saved=p.snapshot()
  assert.ok(saved.source.includes('.'+networkRevision+'.'))
  const source=saved.source.replace('.'+networkRevision+'.','.different.')
  assert.throws(()=>session(event,saved.plan,{...saved,source}),/Run or source has changed/)
  assert.deepEqual(session(event,saved.plan,saved).snapshot(),saved)
})

test('every tissue exchanges through a named bed and the directed hold uses the actual brain maximum',()=>{
  const cfg=input()
  const paused=oral({...cfg,solute:{...cfg.solute,exchangeRatio:0}})
  const control=paused.field(5).tissue
  assert.equal(Object.keys(control).length,17)
  for(const exchange of Object.values(control))assert.deepEqual(exchange,{amount:0,exchange:0,primary:0})
  assert.ok(paused.at(5).blood>0)
  const run=drink()
  for(const key of Object.keys(control)){
    assert.ok(run.field(5).tissue[key].exchange>0)
    assert.ok(run.field(480).tissue[key].exchange<0)
    assert.ok(run.field(480).tissue[key].primary>0)
  }
  for(const halfLife of [3,5,8]){
    const r=drink(halfLife)
    const p=session(directed('coffee'),{...planFor({ event: 'coffee' }, 'male'),halfLife})
    p.seek(19)
    near(p.current().minutes,r.brainPeak!)
    const peak=r.at(r.brainPeak!).brain
    assert.ok(peak>=r.at(r.brainPeak!-1/12).brain&&peak>=r.at(r.brainPeak!+1/12).brain)
  }
})
