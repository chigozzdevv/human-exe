import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { test } from 'node:test'
import { Mesh, MeshBasicMaterial, Triangle, Vector3 } from 'three'
import type { Body } from '#player'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { catalog } from '../../src/viewer/atlas/catalog.ts'
import { assemble, unpack } from '../../src/viewer/geometry.ts'
import { column,connect, type VascularModel } from '../../src/viewer/flow/routes.ts'
import { perfuse } from '../../src/viewer/flow/streams.ts'
import { detailPasses,markers,passageMarkers,tributaries } from '../../src/viewer/flow/markers.ts'
import { vitals } from '../../src/simulation/vitals.ts'
import { exposure } from '../../src/simulation/circulation.ts'
import { outerShell, surface, triangles, vertices } from '../../scripts/alignment/surface.ts'

test('focus follows vessel distance through a junction independently of sampling density',()=>{
  const profile=(mm:number[])=>{
    const path=column(mm.map(x=>({p:new Vector3(x*.001,0,0),radius:.002})))
    return mm.map((_,j)=>Math.fround(path.lighting(j,.25,1.75,1.5)))
  }
  const sparse=profile([0,10,50,90,100])
  const dense=profile([0,1,2,4,10,30,50,90,100])
  assert.deepEqual(sparse,[1.75,1,.25,.875,1.5])
  assert.deepEqual(sparse,[dense[0],dense[4],...dense.slice(-3)])
})

function check(body: Body, network: VascularModel, skin: Triangle[], vessels: Mesh[], outer = surface(skin)) {
  const shell = body === 'male' && network.id.includes('-') ? surface(skin) : outer
  function enclosed(name: string, points: Vector3[], faces: Triangle[]) {
    const outside = points.find(p => !outer.inside(p))
    assert.ok(!outside, `${name} outside skin at ${outside?.toArray()} mm`)
    const cut = faces.find(shell.intersects)
    assert.ok(!cut, `${name} crosses skin near ${cut?.a.toArray()} mm`)
  }
  function checkMesh(mesh: Mesh) {
    const points = vertices(mesh)
    assert.ok(points.length && mesh.geometry.index?.count, mesh.name)
    enclosed(mesh.name, points, triangles(mesh, points))
  }
  for (const vessel of vessels) checkMesh(vessel)
  checkMesh(network.fluid)
  for (const repair of network.repairs) checkMesh(repair)
}

for (const body of ['female', 'male'] as const) {
  test(body + ' vessels and flow stay inside the detailed and overview skins', async () => {
    let previous: Vector3[] | undefined
    let outer: ReturnType<typeof surface> | undefined
    for (const tier of ['anatomy', 'overview']) {
      const id = tier + '-' + body
      const bytes = gunzipSync(readFileSync('assets/' + id + '.bin.gz'))
      const atlas = await prepare(Uint8Array.from(bytes).buffer, id)
      const chest=atlas.bounds.get('pulmonary_vessels')!
      const head=atlas.bounds.get('arteries_head')!
      assert.ok(chest.max.y<head.min.y)
      assert.ok(chest.intersectsBox(atlas.bounds.get('heart')!))
      const skin = triangles(atlas.parts.get('skin')!)
      const vessels = [...atlas.parts.values()].filter(m => catalog.get(m.name)?.system === 'vessels')
      assert.equal(vessels.length, 22)
      if (body === 'male' && tier === 'anatomy') outer = surface(outerShell(skin))
      const network = atlas.vessels!
      check(body, network, skin, vessels, outer)
      continuity(network, vessels)
      junctions(network)
      const samples = network.branches.flatMap(b => [.12,.51,.85].map(t => {
        const p = new Vector3()
        b.sample(t, p)
        return p
      }))
      if (previous) assert.ok(samples.every((p,i) => p.distanceTo(previous![i]) < .00001), id+' detail switch displaced flow')
      previous = samples
      const carotid = network.branches.find(e=>e.to==='lCarotid')!
      const y = body === 'female' ? 1471.30981 : 1558.23615
      const i = carotid.stations.findIndex(s=>s.p.y*1000>y)
      const a = carotid.stations[i-1].p.clone().multiplyScalar(1000)
      const b = carotid.stations[i].p.clone().multiplyScalar(1000)
      assert.equal(carotid.names[carotid.native[i-1]],'carotid_l')
      assert.ok(surface(triangles(atlas.parts.get('carotid_l')!)).inside(a.lerp(b,(y-a.y)/(b.y-a.y))))
      for (const kind of ['arteries', 'veins']) {
        const chest = surface(triangles(atlas.parts.get(kind + '_thorax')!))
        for (const side of ['l', 'r']) {
          const name = kind + '_arm_' + side
          const arm = triangles(atlas.parts.get(name)!)
          assert.ok(arm.some(chest.intersects), id + ' detached shoulder at ' + name)
        }
      }
      atlas.dispose()
    }
  })

  test(body + ' playback vessels and flow stay enclosed at both ends of the breathing cycle', async () => {
    const packed = readFileSync('assets/' + body + '.bin.gz').toString('base64')
    const model = assemble(await unpack(body, packed), () => new MeshBasicMaterial())
    const skin = model.children.find(m => m.name === 'body')!
    const vessels = model.children.filter(m => m.name === 'circulation' || m.name === 'portal')
    assert.equal(vessels.length, 2)
    const network = connect(body,new Map(model.children.map(m=>[m.name,m])))
    continuity(network, vessels)
    for (const weight of [0, 1]) check(body, network, triangles(skin, vertices(skin, weight)), vessels)
    network.dispose()
    for (const mesh of model.children) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  })
}

function junctions(network:VascularModel){
  const {branches,sections,signal,offsets,fluid}=network
  const light=new Float32Array(branches.length).fill(.15)
  const portal=branches.find(e=>e.from==='portal')!.index
  light[portal]=1.8
  perfuse(network,0,null,undefined,undefined,undefined,light)
  for(const {from,to,index,stations}of branches){
    const start=from==='portal'
    if(!start&&to!=='portal')continue
    const end=start?0:stations.length-1
    const {p,radius}=stations[end]
    const axis=stations[start?1:end-1].p.clone().sub(p).normalize()
    const point=new Vector3().fromBufferAttribute(fluid.geometry.attributes.position,sections[index][end][0]).sub(p)
    const opening=point.addScaledVector(axis,-axis.dot(point)).length()
    assert.ok(opening>radius*2/3,network.id+' pinched portal junction at '+from)
    assert.equal(signal.getW(offsets[index]+end),light[portal])
    if(!start)assert.equal(signal.getW(offsets[index]),light[index])
  }
}

function containment(net:VascularModel,inside:(p:Vector3)=>boolean){
  const count=net.branches.length
  const light=new Float32Array(count).fill(2)
  const field={levels:new Float32Array(count).fill(.6),products:new Float32Array(count).fill(.27)}
  const visited=new Set<number>(),q=new Vector3()
  const check:Parameters<typeof markers>[3]=(p,r,strength,_,index)=>{
    if(strength<.002)return
    assert.ok(r>0&&inside(q.copy(p).multiplyScalar(1000)),net.id+' escaped '+net.branches[index].name)
    visited.add(index)
  }
  for(const time of [0,.107,.411,.758,1.2,2.5,5,7.4,15,22.3,25,30]){
    const cycle=vitals(time)
    markers(net,field,cycle,check,detailPasses)
    tributaries(net,field,cycle,light,check,1)
    passageMarkers(net,field,cycle,light,check)
  }
  assert.equal(visited.size,count,net.id+' unsampled vessel')
}

function continuity(network: VascularModel, vessels: Mesh[]) {
  const walls = new Map(vessels.map(m => [m.name, surface(triangles(m))]))
  const { branches, fluid, id } = network
  const index = fluid.geometry.index!.array
  const count = fluid.geometry.attributes.position.count
  const sides = new Set<number>()
  const neighbors = Array.from({length:count},()=>[] as number[])
  for (let i=0;i<index.length;i+=3) for(let k=0;k<3;k++) {
    const a = index[i+k], b = index[i+(k+1)%3]
    assert.ok(!sides.has(a*count+b),id+' repeated directed wall edge')
    sides.add(a*count+b)
    neighbors[a].push(b)
  }
  const seen = new Set([0])
  for (const a of seen) for (const b of neighbors[a]) {
    assert.ok(sides.has(b*count+a),id+' open wall')
    seen.add(b)
  }
  assert.equal(seen.size,count,id+' disconnected vessel surface')
  const faces = triangles(fluid)
  const lumen = surface(faces)
  assert.ok(!faces.some(lumen.intersects), id+' folded wall')
  if(id.includes('-')){
    containment(network,lumen.inside)
    const bed=network.mesentery!
    const circulation=branches[bed.index]
    const first=circulation.stations[bed.fork]
    const last=circulation.stations.at(-1)!
    assert.equal(circulation.to,'gut')
    assert.equal(bed.routes.length,21)
    assert.ok(Math.abs(bed.routes.reduce((sum,r)=>sum+r.share,0)-1)<1e-10)
    const observed=new Map(bed.routes.map(route=>[route,0]))
    for(let i=0;i<8192;i++){
      const route=bed.choose(i)
      observed.set(route,observed.get(route)!+1)
    }
    const p=new Vector3()
    for(const path of bed.routes){
      assert.ok(Math.abs(observed.get(path)!/8192-path.share)<.003)
      assert.ok(path.stations[0].p.equals(first.p))
      assert.ok(path.stations.at(-1)!.p.equals(last.p))
      for(let k=1;k<path.stations.length;k++){
        const a=path.stations[k-1],b=path.stations[k]
        assert.ok(a.at<b.at&&a.radius>0&&b.radius>0)
        assert.ok(!lumen.intersects(new Triangle(a.p.clone().multiplyScalar(1000),b.p.clone().multiplyScalar(1000),b.p.clone().multiplyScalar(1000))))
        assert.ok(bed.sample(path,(a.at+b.at)/2,p)>0)
        assert.ok(lumen.inside(p.multiplyScalar(1000)),id+' intestinal exchange')
      }
    }
    const vein=branches.find(b=>b.from==='gut')!
    assert.ok(vein.stations.every(s=>s.radius>.00058),id+' pinched mesenteric vein')
  }
  for(const view of network.beds.values()){
    for(const v of view.nodes)assert.ok(lumen.inside(v.p.clone().multiplyScalar(1000)),id+' lung junction '+v.id)
    for(const link of view.built){
      for(let k=1;k<link.stations.length;k++){
        const a=link.stations[k-1].p.clone().multiplyScalar(1000)
        const b=link.stations[k].p.clone().multiplyScalar(1000)
        assert.ok(!lumen.intersects(new Triangle(a,b,b)),id+' lung vessel wall at '+link.from+' → '+link.to)
      }
    }
  }
  const p = new Vector3()
  for (const branch of branches) {
    const line = branch.stations.map(s=>s.p.clone().multiplyScalar(1000))
    const name = id+' '+branch.name
    assert.ok(branch.volumeMl>0,name)
    for (const next of branches.filter(n=>n.from===branch.to))
      assert.ok(branch.stations.at(-1)!.p.equals(next.stations[0].p),name)
    for (const [i,a] of line.entries()) {
      assert.ok(lumen.inside(a),name+' station '+i)
      if (!i) continue
      const step = new Triangle(line[i-1],a,a)
      assert.ok(!lumen.intersects(step),name+' wall crossing at '+i)
      const native = branch.native[i-1]
      if (native >= 0) assert.ok(!walls.get(branch.names[native])!.intersects(step),name+' crosses source wall at '+i)
    }
    for(let i=0;i<=30;i++) {
      assert.ok(branch.sample(i/30,p)>0)
      assert.ok(lumen.inside(p.multiplyScalar(1000)),name+' parcel '+i)
    }
  }

  if(id.includes('-')){
    assert.equal(network.kidneys.length,2)
    const q=new Vector3(),next=new Vector3()
    for(const k of network.kidneys){
      const {supply,drain,transit,clock,unit,bed}=k
      assert.ok(supply.t<.417&&drain.t>.583)
      assert.ok(unit.inlet.getPointAt(0).distanceTo(supply.p)<1e-10)
      assert.ok(unit.outlet.getPointAt(1).distanceTo(drain.p)<1e-10)
      for(const port of [supply,drain]){
        bed.sample(port.t,p)
        assert.ok(transit(port.t,0,q)!>0)
        assert.ok(p.distanceTo(q)<1e-9)
      }
      const visited=new Set()
      for(let lane=0;lane<400&&visited.size<28;lane++){
        const pair=clock.lane(lane)
        if(visited.has(pair))continue
        visited.add(pair)
        for(const t of [.417,.583]){
          transit(t-1e-8,lane,p)
          transit(t+1e-8,lane,q)
          assert.ok(p.distanceTo(q)<1e-8)
        }
        for(let i=0;i<=72;i++){
          const f=.417+.166*i/72
          assert.ok(transit(f,lane,p)!>0)
          clock.place(clock.length*i/72,lane,q,unit).applyMatrix4(unit.world)
          assert.ok(p.distanceTo(q)<1e-9)
          assert.ok(lumen.inside(p.multiplyScalar(1000)),id+' '+k.side+' renal lane '+lane+' / '+i)
        }
      }
      assert.equal(visited.size,28)
      for(let i=0;i<=720;i++){
        unit.tubule.getPointAt(i/720,p).multiplyScalar(1000)
        assert.ok(lumen.nearest(p,q,next,.12)>.0248,id+' '+k.side+' tubule clearance at '+i)
      }
      for(const key of ['inlet','outlet'] as const){
        const path=unit[key]
        const steps=Math.ceil(path.getLength()/.000015)
        p.copy(path.getPointAt(0)).multiplyScalar(1000)
        for(let i=1;i<=steps;i++){
          path.getPointAt(i/steps,q).multiplyScalar(1000)
          assert.ok(!lumen.intersects(new Triangle(p,q,q)),id+' '+k.side+' '+key+' at '+i)
          p.copy(q)
        }
      }
      for(const time of [0,.875,33.8]){
        let count=0
        clock.particles(time,unit,(v,f,particle)=>{
          assert.ok(f>=0&&f<=1&&Number.isInteger(particle))
          next.copy(v).multiplyScalar(1000)
          assert.ok(lumen.inside(next),id+' renal tracer '+k.side+' / '+particle)
          count++
        })
        assert.ok(count>0&&count<=89)
      }
    }
  }
  const levels = Float32Array.from(branches, e => exposure(e.index, .01, 5, network.body))
  assert.ok(levels.some(v => v > 0))
  perfuse(network, 3, null, {levels})
  const first = network.signal.array.slice()
  const {address,signal,offsets,exchange,beds}=network
  const countMain=branches.length
  assert.equal(address.count,count)
  const exchangeBranches=new Set([...beds.keys(),...network.acini.keys(),...network.kidneys.map(k=>k.bed.index),...network.muscles.map(s=>s.bed.index)])
  if(id.includes('-'))assert.equal(network.muscles.length,4)
  assert.deepEqual(new Set(exchange.keys()),exchangeBranches)
  const visited=new Uint8Array(count)
  for(const [index,rows]of network.sections.entries()){
    for(const [j,ring]of rows.entries()){
      const sample=address.getX(ring[0]),parent=address.getY(ring[0])
      assert.ok(parent<countMain&&sample>=countMain&&sample<signal.count)
      if(index<countMain){
        assert.equal(sample,offsets[index]+j)
        assert.equal(parent,index)
      }else {
        assert.ok(exchangeBranches.has(parent))
        assert.ok(sample>=exchange.get(parent)!)
      }
      assert.equal(signal.getY(sample),signal.getY(offsets[parent]))
      for(const v of ring) {
        assert.equal(address.getX(v),sample)
        assert.equal(address.getY(v),parent)
        visited[v]++
      }
    }
  }
  assert.ok(visited.every(v=>v===1))
  for (const { index } of branches) {
    const sections = network.sections[index]
    const vertex = sections[Math.floor(sections.length/2)][0]
    const expected = 1-Math.exp(-2.8*levels[index])
    assert.ok(Math.abs(network.signal.getY(network.address.getX(vertex))-expected) < 1e-6, id+' misplaced tracer '+index)
  }
  perfuse(network, 3.6, null, {levels})
  assert.ok(network.signal.array.some((v,i) => i%4===0 && Math.abs(v-first[i])>.001), id+' stationary blood')
  perfuse(network, 3, null, {levels})
  assert.ok(network.signal.array.every((v,i) => Number.isFinite(v) && v===first[i]), id+' inconsistent seek')
}
