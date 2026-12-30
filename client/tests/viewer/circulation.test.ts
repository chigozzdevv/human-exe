import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { Box3, MeshBasicMaterial } from 'three'
import { assemble, unpack } from '../../src/viewer/geometry.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { engine } from '#simulation'
import { drinkModel } from '../../src/simulation/drink/model.ts'
import { library, resolve } from '#events'
import { bloodVolume, circuit, exposure, loops, locate, models, circulation } from '../../src/simulation/circulation.ts'
import { connect, type VascularModel } from '../../src/viewer/flow/routes.ts'
import { destination } from '../../src/viewer/atlas/request.ts'
import { goBack, level, selectSystem, view, visit } from '../../src/viewer/atlas/state.ts'

const { parameters } = drinkModel('caffeine')

test('each body conserves flow and volume through the same connected network', () => {
  for (const body of ['female','male'] as const) {
    const edges = models[body]
    assert.equal(edges.length,98)
    assert.equal(new Set(edges.map(e => e.from)).size,77)
    assert.ok(Math.abs(edges.reduce((n,e)=>n+e.ml,0)-5000)<1e-8)
    for (const edge of edges) {
      const sum = (list: typeof edges) => list.reduce((n,e) => n+e.flow,0)
      assert.equal(sum(edges.filter(e=>e.to===edge.to)),sum(edges.filter(e=>e.from===edge.to)))
      assert.ok(Math.abs(circulation[body].reduce((n,l)=>n+(l.edges.includes(edge)?l.flow:0),0)-edge.flow)<1e-8)
    }
  }
  assert.notDeepEqual(models.female.map(e=>e.ml),models.male.map(e=>e.ml))
})

test('registered landmarks fall within the matching atlas and playback organ bounds', async () => {
  const shared = { heart:['ra','rv','la','lv','root'], liver:['liver','hepatic'],
    brain:['lBrain','rBrain','lDrain','rDrain','basilar'] }
  const atlas = { ...shared, aorta:['arch','archL','distal','abdomen','renal'], spleen:['spleen'],
    lung_l:['lLung','lAlveoli'], lung_r:['rLung','rAlveoli'], kidney_l:['lKidney','lHilum'], kidney_r:['rKidney','rHilum'],
    hand_l:['lHand','lPalm'], hand_r:['rHand','rPalm'], foot_l:['lFoot','lAnkle'], foot_r:['rFoot','rAnkle'] }
  const playback = { ...shared, lungs:['lLung','rLung','rAlveoli','lAlveoli'], kidneys:['lKidney','rKidney','lHilum','rHilum'],
    gut:['gut','bowel'], portal:['portal'] }
  for (const body of ['female','male'] as const) {
    const check = (network: VascularModel, bounds: Map<string,Box3>, groups: Record<string,string[]>) => {
      const points = new Map(network.branches.map(p => [p.from,p.stations[0].p]))
      for (const [key, nodes] of Object.entries(groups)) for (const n of nodes)
        assert.ok(bounds.get(key)!.distanceToPoint(points.get(n)!) <= .001,network.id+' '+key+' '+n)
    }
    const id = 'anatomy-'+body
    const raw = gunzipSync(readFileSync('assets/'+id+'.bin.gz'))
    const model = await prepare(Uint8Array.from(raw).buffer,id)
    check(model.vessels!,model.bounds,atlas)
    model.dispose()
    const data = readFileSync('assets/'+body+'.bin.gz')
    const meshes = assemble(await unpack(body,data),()=>new MeshBasicMaterial())
    const bounds = new Map(meshes.children.map(m=>[m.name,new Box3().setFromObject(m)]))
    const network = connect(body,new Map(meshes.children.map(m=>[m.name,m])))
    check(network,bounds,playback)
    network.dispose()
    for (const mesh of meshes.children) { mesh.geometry.dispose(); mesh.material.dispose() }
  }
})

test('each moving marker returns via the lungs and weighted routes reproduce every edge flow', () => {
  for (const edge of circuit) {
    const q = loops.reduce((n,l) => n + (l.edges.includes(edge) ? l.flow : 0),0)
    assert.ok(Math.abs(q-edge.flow)<1e-8,edge.name)
  }
  for (const loop of loops) {
    const nodes = loop.edges.map(e => e.from)
    for (const k of ['ra','rv','trunk','la','lv']) assert.ok(nodes.includes(k))
    assert.ok(nodes.includes('lAlveoli') !== nodes.includes('rAlveoli'))
    if (nodes.includes('gut')) assert.deepEqual(nodes.slice(nodes.indexOf('gut'),nodes.indexOf('ra')),
      ['gut','portal','liver','hepatic','ivc'])
    let time = 0
    for (const edge of loop.edges) {
      const p = locate(loop,time + edge.transit/2)
      assert.equal(p.index,edge.index)
      assert.ok(Math.abs(p.fraction-.5)<1e-9)
      time += edge.transit
    }
    assert.deepEqual(locate(loop,time),locate(loop,0))
  }
})

test('WebAssembly transport starts in the gut, reaches the liver first and preserves mass across seeks', () => {
  const n = circuit.length
  const at = (from: string) => exposure(circuit.find(e => e.from === from)!.index,.01,5)
  const initial = ['gut','portal','liver','ivc','ra','trunk','lAlveoli','lv','rCarotid'].map(at)
  assert.ok(initial.every((v,i) => v>0 && (!i || v<initial[i-1])))
  assert.equal(bloodVolume,5000)
  assert.ok(Math.abs(circuit.reduce((v,e)=>v+e.ml,0)-bloodVolume)<1e-8)
  for (const half of parameters.choices) {
    for (const minutes of [0,1,480,1440,.1,60,1]) {
      const mass = Array.from({length:n+2},(_,i)=>engine.tracer(i,minutes,half,parameters.absorptionPerHour))
      assert.ok(mass.every(v=>Number.isFinite(v) && v>=0))
      assert.ok(Math.abs(mass.reduce((s,v)=>s+v,0)-1)<1e-9)
      const systemic = engine.oral_signal(1,minutes,half,parameters.absorptionPerHour,1,parameters.volumeLitres)
      assert.ok(Math.abs(mass.slice(0,n).reduce((s,v)=>s+v,0)-systemic)<1e-8)
    }
  }
  assert.deepEqual(['gut','portal','liver','ivc','ra','trunk','lAlveoli','lv','rCarotid'].map(at),initial)
})

test('organ readouts preserve recorded units and only appear on bound signals', () => {
  const mapped = new Set<string>()
  for (const entry of library.values()) for (let i=0;i<entry.tracks.length;i++) {
    const e = resolve(entry.id,i)
    if (!e.track || !e.regions) continue
    mapped.add(entry.id)
    const run = e.model()
    for (const [label,region] of Object.entries(e.regions)) {
      const f = run.fields.find(f => f.label === label)!
      assert.ok(['brain','muscles','vessels'].includes(region))
      assert.equal(f.unit,entry.id.includes('nicotine') ? '% of own peak' : 'mg/L')
      assert.equal(run.at(run.time[2])[f.key],f.values[2])
    }
  }
  assert.deepEqual(mapped,new Set(['metronidazole','azithromycin','nicotine-patch','cigarette-nicotine','nicotine-gum']))
})

test('vessel destinations and the H01 specimen preserve the way back', () => {
  selectSystem('all')
  visit(destination('vessels', 'female')!)
  assert.equal(view().system,'vessels')
  for (const mode of ['cutaway', 'lumen', 'wall']) {
    visit(destination(mode, 'male')!)
    assert.equal(view().artery,mode)
    level('cortical')
    assert.equal(view().artery,null)
    goBack()
    assert.equal(view().artery,mode)
  }
  goBack()
  assert.equal(view().artery,'cutaway')
  goBack()
  assert.equal(view().scale,'brain')
  goBack()
  assert.equal(view().system,'vessels')
})
