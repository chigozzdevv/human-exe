import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planFor, execute } from '#assistant'
import { intentCatalog } from '../../scripts/intents.ts'
import { library, resolve } from '#events'
import { session, type Body } from '#player'
import { plasmaStation,transitAt,type Handoff } from '../../src/player/transit.ts'
import type { Observation } from '../../src/simulation/activity.ts'
import { recording } from '#simulation'
import { encode } from '../../src/sync/storage.ts'

function open(id: string, selection = 0, body: Body = 'female') {
  const plan = planFor({ event: id, selection }, body)
  assert.ok(plan)
  return session(resolve(id, selection), plan)
}

test('the model sees the full catalogue with names, aliases and supported routes on both bodies', () => {
  assert.equal(library.size, 117)
  const catalog = intentCatalog()
  for (const { events } of [catalog.female, catalog.male]) {
    assert.equal(events.coffee.runs[0].substance, 'caffeine')
    assert.equal(events.ethanol.runs[0].substance, 'ethanol')
    for (const run of events.paracetamol.runs) assert.equal(run.substance, 'paracetamol')
    assert.equal(events.water.runs[0].substance, undefined)
    assert.equal(events.exercise.runs[0].substance, undefined)
  }
  let runs=0,fields=0
  for (const [id, e] of library) {
    for (const body of ['female', 'male'] as const) {
      const { events, routes } = catalog[body]
      assert.equal(events[id].name, e.name)
      assert.equal(events[id].category, e.category)
      assert.equal(events[id].subcategory, e.subcategory)
      assert.equal(events[id].route, e.route)
      for (const alias of e.aliases) assert.ok(alias === id || events[id].aliases.includes(alias), alias)
      assert.equal(events[id].runs.length, e.tracks.length)
      for (const [selection, run] of events[id].runs.entries()) {
        const plan = planFor({ event: id, selection }, body)
        assert.equal(plan.event, id)
        assert.ok(routes[run.path].chapters.length, id)
      }
    }
    assert.ok(e.tracks.length, id)
    for(const selection of e.tracks.keys()) {
      const run=resolve(id,selection)
      assert.ok(run.journey||run.depiction,id+' lacks an anatomical presentation')
      assert.deepEqual(run.references,['female','male'])
      runs++
      fields+=Object.keys(run.signals).length
    }
  }
  assert.equal(runs,146)
  assert.equal(fields,892)
  for (const term of ['water with coffee', 'IV ibuprofen', '200 mg losartan', 'exercise and coffee',
    'exercise 3 times', 'deep breathing plus exercise', 'show me aspirin and alcohol', 'smoking with subtitles'])
    assert.throws(() => planFor({ event: term }, 'male'), RangeError, term)
})

test('every timeline round trips through the clock, including every stored row and gap', t => {
  let rows = 0, runs = 0, channels = 0
  for (const [id, entry] of library) {
    if (resolve(id).journey) continue
    for (const [selection, track] of entry.tracks.entries()) {
      const p = open(id, selection)
      assert.equal(p.current().source, track.time[0])
      const fields = track.groups.flatMap(g => g.series)
      channels += fields.length
      for (const [i, source] of track.time.entries()) {
        p.seek(p.cut.seek(source))
        const frame = p.current()
        assert.equal(frame.row, i, id)
        assert.equal(frame.sampled, source)
        assert.deepEqual(Object.values(frame.values), fields.map(f => f.values[i]))
        if (i) {
          p.seek(p.cut.seek((source + track.time[i - 1]) / 2))
          assert.equal(p.current().row, i - 1)
          p.step(1)
          assert.equal(p.current().row, i)
        }
        rows++
      }
      assert.equal(p.current().film, 30)
      p.step(-1)
      assert.equal(p.current().row, track.time.length - 2)
      runs++
    }
  }
  t.diagnostic(JSON.stringify({ rows, runs, channels }))
})

test('missing readings, source units and nonzero starts survive questions and seeking', () => {
  const p = open('water')
  execute(p, { op: 'seek', amount: 2517.98, unit: 'seconds' }, 0)
  assert.ok(Number.isFinite(p.current().values['0-0']))
  execute(p, { op: 'seek', amount: 2518, unit: 'seconds' }, 0)
  assert.match(execute(p, { op: 'current' }, 0), /Unavailable/)
  const f = p.current()
  p.signal('1-0')
  assert.equal(p.current().source, f.source)
  assert.ok(Number.isFinite(p.current().values['1-0']))
  const sugar = open('glucose', 1)
  assert.equal(sugar.current().source, 15)
  assert.match(execute(sugar, { op: 'compare' }, 0), /Sucrose/)
  assert.throws(() => execute(sugar, { op: 'seek', amount: 0, unit: 'minutes' }, 0), /Outside/)
  const nicotine = open('nicotine-patch')
  assert.match(execute(nicotine, { op: 'seek', amount: 10, unit: 'minutes' }, 0), /percent/)
  execute(nicotine, { op: 'seek', amount: 70, unit: 'percent' }, 0)
  assert.equal(nicotine.current().source, 70)
})

test('invalid data cannot become a recording', () => {
  const track = library.get('exercise')!.tracks[0]
  for (const time of [[], [0], [0, 0], [0, Infinity], [1, 0], [0, 1]])
    assert.throws(() => recording({ ...track, time }))
  const invalid = JSON.parse(JSON.stringify({ ...track, clock: 'unknown' }))
  assert.throws(() => recording(invalid))
})

test('reopening preserves the bookmark, time, signal and pose while paused on both references', () => {
  for (const [id, e] of library) for (const i of e.tracks.keys()) {
    const p = open(id, i)
    p.seek(19)
    p.signal(Object.keys(p.event.signals).at(-1)!)
    p.orbit(0.3, -0.2, 1.7)
    const before = p.current()
    p.bookmark()
    p.reference('male')
    if (p.event.journey) p.compare(8)
    p.replay(p.event.journey ? 'brain' : 'run', 0.5, 0)
    p.clock.tick(2000)
    const saved = JSON.parse(encode(p.snapshot()))
    const resumed = session(resolve(id, i), saved.plan, saved)
    assert.equal(resumed.clock.playing, false)
    assert.deepEqual(resumed.snapshot(), saved)
    resumed.restore()
    const after = resumed.current()
    for (const field of ['film', 'source', 'values', 'body', 'signal', 'pose', 'chart', 'view', 'rate'] as const)
      assert.deepEqual(before[field], after[field], field)
    for (const change of [{ film: 300 }, { signal: 'nonsense' }, { pose: null }, { rate: -1 }]) {
      const invalid = { ...saved, position: { ...saved.position, ...change } }
      assert.throws(() => session(resolve(id, i), saved.plan, invalid))
    }
    assert.throws(() => session(resolve(id, i), saved.plan, { ...saved, source: 'obsolete' }))
  }
})

test('motion comes only from absolute rates and lung volume, and is reversible', () => {
  assert.equal(resolve('fentanyl').motion, undefined)
  for (const id of ['breath', 'exercise', 'cough']) {
    const p = open(id)
    const motion = p.event.motion
    assert.ok(motion)
    const samples = []
    for (let i = 0; i <= 100; i++) {
      p.seek(30 * i / 100)
      samples.push(motion(p.current()))
    }
    assert.ok(samples.every(s => s.heart >= 0 && s.heart <= 1 && s.lungs >= 0 && s.lungs <= 1))
    assert.ok(samples.some(s => s.lungs > 0.25))
    assert.equal(samples.some(s => s.heart > 0), id === 'exercise')
    for (let i = 100; i >= 0; i--) {
      p.seek(30 * i / 100)
      assert.deepEqual(motion(p.current()), samples[i])
    }
  }
})

test('preparations, signal selection and recorded chapter boundaries', () => {
  const exercise = planFor({ event: 'exercise', signal: '2-0', seconds: 60 }, 'female')
  assert.ok(exercise)
  const p = session(resolve('exercise'), exercise)
  assert.equal(p.current().signal, '2-0')
  assert.equal(p.current().values['2-0'], 72.05)
  execute(p, { op: 'replay', target: 'recovery', rate: .5 }, 0)
  assert.equal(p.current().source, 1830.02)
  assert.equal(p.current().values['0-0'], 0)
  p.clock.tick(60000)
  assert.equal(p.current().values['2-0'], 105.83)
  p.restore()
  assert.equal(p.current().source, 0)
  const breath = open('breath')
  execute(breath, { op: 'replay', target: 'peak' }, 0)
  assert.equal(breath.current().source, 1.04)
  for (const event of ['paracetamol', 'eggs', 'milk', 'breath']) {
    assert.equal(planFor({ event }, 'male').event, event)
  }
  for (const event of ['aspirin', 'milk']) {
    assert.equal(planFor({ event, selection: 1 }, 'male').selection, 1)
    assert.throws(() => planFor({ event, selection: 99 }, 'male'))
  }
})

test('each recording enters and leaves the vascular camera on the same branch',()=>{
  const routed=new Set(),arms=new Set<string>(),runs=new Set<string>()
  const onward=new Set<string>(),returns=new Set<string>(),destinations=new Set<string>()
  for(const [id,e] of library)for(const index of e.tracks.keys()){
    const plan = planFor({ event: id, selection: index }, 'female')
    assert.ok(plan)
    const p=session(resolve(id,index),plan)
    const scene=p.event.depiction
    if(!scene)continue
    let previous:Handoff|undefined
    let last=''
    for(let n=0;n<=125;n++){
      p.seek(plan.seconds*n/125)
      const sample:Observation=scene.sample(p.current())
      const v=sample.medicine??sample.visit
      if(!v||sample.axis||v.site===last)continue
      const route=sample.exposure?.spec.route
      const enter=transitAt({...v,phase:0},route)
      const message=id+' '+index+' / '+last+' → '+v.site
      assert.ok(Math.abs((enter?.weight??0)-(previous?.weight??0))<1e-8,message)
      if(enter?.weight)assert.ok(Math.abs(previous!.t-enter.t)<1e-8,message)
      if(enter)assert.ok(Number.isFinite(enter.t)&&Number.isFinite(enter.weight),message)
      if(v.from==='plasma'&&enter?.entry){
        onward.add(id)
        returns.add(id+'/'+index)
        destinations.add(v.site)
        assert.equal(enter.entry.region,'forearm')
        assert.equal(enter.entry.start,plasmaStation)
        const span=v.transferEnd??1
        assert.ok(span>0&&span<=1,message)
        const early=transitAt({...v,phase:.14*span},route)
        assert.ok(early&&early.entry&&early.entry.progress>0&&early.entry.progress<1,message)
        const end=transitAt({...v,phase:.792*span},route)!
        assert.ok(end.weight>.5,message)
        assert.equal(transitAt({...v,phase:span},route)?.weight,0,message)
        if(v.site==='brain')assert.ok(end.t>.94,message)
        if(v.site==='artery')assert.ok(end.gastric&&end.gastric>.48&&end.gastric<.6,message)
        if(v.site==='lungs')assert.ok(end.t>.426&&end.t<.494,message)
        if(v.site==='kidney')assert.ok(end.renal>.6,message)
        if(v.site==='heart')assert.equal(end.supply?.organ,'coronary')
        if(v.site==='muscle'||v.site==='liver'||v.site==='pancreas')assert.equal(end.supply?.organ,v.site)
      }
      if(enter?.arm!=null){
        arms.add(id)
        runs.add(id+'/'+index)
        assert.equal(v.site,'plasma')
        assert.equal(enter.arm,0)
        const end=transitAt({...v,phase:.44},route)
        assert.ok(end&&end.weight===1&&end.arm===1&&Math.abs(end.t-.699)<1e-8,message)
      }
      previous=transitAt({...v,phase:1},route)
      if(previous)routed.add(id)
      assert.equal(transitAt({...v,locked:true},route),undefined)
      last=v.site
    }
    assert.ok(!previous?.weight,id)
  }
  assert.equal(arms.size,60)
  assert.equal(runs.size,69)
  for(const intake of ['glucose/1','sucrose/0'])assert.ok(runs.has(intake))
  assert.equal(onward.size,41)
  for(const meal of ['rice-beans','rice-plantain','beans-plantain'])assert.ok(returns.has(meal+'/0'))
  assert.ok(returns.has('vitamin-c/1'))
  assert.equal(returns.size,47)
  for(const id of ['amoxicillin','cefuroxime-axetil'])assert.ok(returns.has(id+'/0'))
  assert.ok(returns.has('metformin/0'))
  for(const arm of [0,1])assert.ok(returns.has('paracetamol/'+arm))
  assert.ok(returns.has('melatonin/0'))
  assert.ok(returns.has('thc-oral/0'))
  assert.ok(returns.has('ciprofloxacin/0'))
  assert.ok(returns.has('carbamazepine/0'))
  assert.ok(returns.has('lansoprazole/1'))
  assert.deepEqual([...destinations].sort(),['artery','brain','heart','kidney','liver','lungs','muscle','pancreas'])
  for(const id of ['ondansetron','ciprofloxacin','pralidoxime','losartan','furosemide'])assert.ok(routed.has(id))
})

test('binding views use recorded structures across preparations',()=>{
  const structures=new Set<string>(),events=new Set<string>()
  let runs=0
  for(const [id,e] of library)for(const index of e.tracks.keys()){
    const p=open(id,index)
    const scene=p.event.depiction
    if(!scene?.sections.binding)continue
    const observation=scene.sample(p.current())
    const site=observation.binding??observation.medicine?.binding
    assert.ok(site&&site.atoms.length&&site.trace.length,id)
    structures.add(site.id)
    events.add(id)
    runs++
  }
  assert.equal(structures.size,43)
  assert.equal(events.size,53)
  assert.equal(runs,67)
})
