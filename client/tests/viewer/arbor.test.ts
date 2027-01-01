import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { test } from 'node:test'
import { Box3,Ray,Triangle,Vector3,type Mesh } from 'three'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { type WallRegion } from '../../src/viewer/flow/walls.ts'
import { type VascularModel } from '../../src/viewer/flow/routes.ts'
import { perfuse } from '../../src/viewer/flow/streams.ts'
import { attenuation } from '../../src/viewer/flow/particles.ts'
import { probe,reading } from '../../src/viewer/flow/pick.ts'
import { regionalFlow } from '../../src/simulation/perfusion.ts'
import { edgeIndex } from '../../src/simulation/transport.ts'
import { vitals } from '../../src/simulation/vitals.ts'
import { topology,compatible,decimate } from '../../scripts/walls/decimate.ts'
import { trunks } from '../../scripts/arbor/parts.ts'
import { forest,type Reconstruction } from '../../scripts/arbor/topology.ts'
import { circulation } from '../../scripts/walls/sampling.ts'
import { components } from '../../scripts/walls/regions.ts'
import { surface,triangles,vertices } from '../../scripts/alignment/surface.ts'

function blocks(mesh:Mesh,active:Map<WallRegion,Triangle[]>,check=false){
  const {geometry}=mesh
  const regions=geometry.userData.regions as WallRegion[]
  const points=vertices(mesh)
  const ix=geometry.index!.array,faces=triangles(mesh,points)
  const invariants:number[][]=[]
  let at=0
  for(const part of regions){
    const {first,count,length}=part
    active.set(part,faces.slice(at/3,(at+length)/3))
    if(check){
      const local=points.slice(first,first+count),faces=ix.slice(at,at+length).map(v=>v-first)
      const paths=components(local,faces)
      const {chi,boundary,pinch,reverse}=topology({points:local,faces:Array.from(faces)})
      invariants.push([chi,boundary,pinch,reverse])
      assert.equal(paths.length,1,mesh.name+' '+part.id)
      assert.equal(new Set(paths[0]).size,count)
    }
    at+=length
  }
  assert.equal(at,ix.length)
  return invariants
}

function geometry(net:VascularModel,parts:Map<string,Mesh>){
  const {assigned,grafts,byId}=net.arbor!
  const surfaces=new Map<WallRegion,Triangle[]>()
  const boundaries:number[][]=[]
  for(const organ of parts.values())if(organ.geometry.userData.regions)boundaries.push(...blocks(organ,surfaces,true))
  const fittings=new Map<WallRegion,Triangle[]>()
  for(const m of grafts)blocks(m,fittings,true)
  const tubes=new Map([...fittings].map(([r,f])=>[assigned.get(r)!.patch,f]))
  const trunk=net.branches.map(()=>[] as Triangle[])
  for(const [i,t]of triangles(net.fluid).entries())trunk[net.labels[i]].push(t)
  const closest=new Vector3(),normal=new Vector3()
  const hulls=new Map<number,ReturnType<typeof surface>>()
  function hull(i:number){
    const old=hulls.get(i)
    if(old)return old
    const f=i<0?trunk[-1-i]:surfaces.get(byId[i].record)!
    const wall=surface(f)
    hulls.set(i,wall)
    return wall
  }
  assert.equal(surfaces.size,byId.length)
  assert.equal(byId.length,net.body==='female'?1098:1090)
  const regions=byId.map(({record,link})=>{
    const faces=surfaces.get(record)!
    const bounds=new Box3()
    for(const f of faces)bounds.expandByPoint(f.a).expandByPoint(f.b).expandByPoint(f.c)
    return {label:String(link.patch),side:circulation(record),bounds,faces,shape:()=>hull(link.patch)}
  })
  for(const [patch,faces]of tubes){
    const bounds=new Box3()
    for(const f of faces)bounds.expandByPoint(f.a).expandByPoint(f.b).expandByPoint(f.c)
    const wall=surface(faces)
    regions.push({label:'connection '+patch,side:regions[patch].side,bounds,faces,shape:()=>wall})
  }
  for(const {b,box,faces,wall,side}of trunks(net)){
    hulls.set(-1-b.index,wall)
    regions.push({label:b.name,side,bounds:box,faces,shape:()=>wall})
  }
  for(const [i,a]of regions.entries())for(let j=i+1;j<regions.length;j++){
    const b=regions[j]
    if(a.side===b.side||!a.bounds.intersectsBox(b.bounds))continue
    const [small,large]=a.faces.length<b.faces.length?[a,b]:[b,a]
    assert.ok(!small.faces.some(large.shape().intersects),net.id+' crossing between '+a.label+' and '+b.label)
    for(const [outer,inner]of [[a,b],[b,a]]){
      if(!outer.bounds.containsBox(inner.bounds))continue
      const {inside}=outer.shape()
      assert.ok(!inner.faces.every(f=>inside(f.a)&&inside(f.b)&&inside(f.c)),
        net.id+' vessel '+inner.label+' enclosed by '+outer.label)
    }
  }
  for(const {record,link}of byId){
    const {patch,parent,atParent,atPatch}=link
    const key=net.id+' '+patch+' '+record.id+' to '+parent
    const route=net.branches[link.route]
    if(/inferior phrenic artery$/i.test(record.label??'')){
      assert.equal(route.from,'abdomen',key)
      assert.equal(route.to,'renal',key)
      if(parent>=0)assert.equal(byId[parent].record.label,record.label,key)
      else assert.ok(record.id==='FJ3514'||record.id==='FJ3619',key)
    }
    if(record.label==='Inferior phrenic vein'){
      assert.equal(route.from,'lGonadReturn',key)
      assert.equal(route.to,'renalReturn',key)
      assert.equal(byId[parent].record.label,record.id==='FJ3447'?'Left renal vein':record.label,key)
    }
    if(record.id==='FJ3621')assert.equal(byId[parent].record.id,'FJ3619',key)
    if(record.id==='FJ3623')assert.equal(byId[parent].record.id,'FJ3621',key)
    if(record.id==='FJ3450')assert.equal(byId[parent].record.id,'FJ3447',key)
    if(record.id==='FJ3493'||record.id==='FJ3589'){
      const left=record.id==='FJ3589',box=regions[patch].bounds
      assert.equal(record.label,(left?'Left':'Right')+' ascending lumbar vein')
      assert.ok(left?box.min.x>0:box.max.x<0,key)
      assert.equal(route.from,left?'lCava':'rCava',key)
      assert.equal(route.to,'iliacReturn',key)
    }
    if(record.label==='Hemiazygos vein'){
      assert.equal(byId[parent].record.label,'Azygos vein',key)
      assert.equal(route.from,'svc',key)
    }
    const a=hull(patch),b=hull(parent)
    const start=new Vector3().fromArray(atParent),end=new Vector3().fromArray(atPatch)
    assert.ok(a.nearest(end,closest,normal)<.0001,key+' on daughter')
    assert.ok(b.nearest(start,closest,normal)<.0001,key+' on parent')
    if(link.enclosed){
      assert.ok(record.reconstructed&&parent<0&&net.branches[link.route].stations.some(v=>a.inside(v.p.clone().multiplyScalar(1000))),key)
    }else if(link.sleeve){
      const faces=tubes.get(patch)!
      assert.ok(faces?.some(a.intersects),key+' distal weld')
      assert.ok(faces.some(b.intersects),key+' proximal weld')
    }else assert.ok(start.distanceTo(end)<.00002,key+' shared contact')
  }
  return boundaries
}

function timing(net:VascularModel,parts:Map<string,Mesh>){
  const {assigned,flows,order,byId}=net.arbor!
  assert.equal(new Set(order).size,byId.length)
  const end=order.slice()
  for(const {link}of byId){
    let j=link.parent
    while(j>=0){
      end[j]=Math.max(end[j],order[link.patch])
      j=byId[j].link.parent
    }
  }
  for(const m of flows){
    const g=m.geometry,phases=g.getAttribute('currentPhase')
    const path=g.getAttribute('tributaries')
    assert.equal(path.count,phases.count)
    const fitting=!!g.getAttribute('supply')&&net.arbor!.grafts.some(s=>s.geometry===g)
    const source=fitting?g:parts.get(m.name)!.geometry
    for(const r of source.userData.regions as WallRegion[]){
      if(!fitting&&r.reconstructed)continue
      const link=assigned.get(r)!,e=net.branches[link.route]
      const [entry,exit,low,peak]=link.transit
      assert.ok(entry>=0&&entry<=1.00000001&&e.flow>0)
      const intrahepatic=e.from==='portal'&&/portal vein/i.test(r.label??'')
      assert.equal(exit,r.vein&&!intrahepatic?0:1,net.id+' '+r.id+' direction')
      if(r.id==='FJ3596')assert.equal(byId[link.parent].record.id,'FJ3432')
      if(r.id==='FJ3597'){
        assert.equal(e.from,'gut')
        assert.equal(byId[link.parent].record.label,'Superior mesenteric vein')
      }
      if(r.id==='FJ3502')assert.equal(e.from,'splenic')
      if(r.id==='FJ3500'||r.id==='FJ3595'){
        assert.equal(net.arbor!.byId[link.parent].record.id,'FJ1853')
        const [start,end]=net.arbor!.byId[link.parent].link.transit
        assert.ok(link.origin!>0)
        assert.ok(Math.abs(entry-(start+(end-start)*link.origin!))<1e-6)
      }
      let min=Infinity,max=-Infinity
      const sign=exit?1:-1
      for(let j=r.first;j<r.first+r.count;j++){
        assert.equal(path.getX(j),order[link.patch])
        assert.equal(path.getY(j),end[link.patch])
        const t=sign*(phases.getX(j)-(link.origin??0))
        assert.ok(t>=low-1e-7&&t<=peak+1e-7)
        if(fitting)assert.ok(t>=max)
        min=Math.min(min,t)
        max=Math.max(max,t)
      }
      if(!fitting){
        assert.ok(max>min,net.id+' static '+r.id+' '+link.patch)
        assert.ok(Math.abs(max-peak)<1e-7)
      }
    }
  }
}

function vertebral(net:VascularModel,parts:Map<string,Mesh>){
  const {byId,surfaces}=net.arbor!
  const feeds=net.branches.filter(b=>b.to==='basilar')
  const total=feeds.reduce((s,b)=>s+b.flow,0)
  assert.equal(feeds.length,2)
  const a=feeds[0],b=feeds[1]
  const levels=new Float32Array(net.branches.length),products=levels.slice(),gradient=levels.slice()
  levels[a.index]=.375
  gradient[a.index]=.25
  products[b.index]=.8
  perfuse(net,3,null,{levels,products,gradient})
  const parent=.625*a.flow/total,product=.8*b.flow/total
  const slots=new Set<number>()
  let checked=0
  for(const {record,link}of byId){
    const name=record.label??''
    if(/(middle cerebral|posterior parietal) artery/i.test(name)){
      assert.match(net.branches[link.route].name,/carotid|cerebral arteries/i)
    }
    if(!/basilar artery|posterior cerebral artery|superior cerebellar|pontine artery|thalamoperforating|thalamogeniculate/i.test(name))continue
    const geometry=surfaces.get(record)!,indices=geometry.index!
    const inlet=geometry.attributes.tracerInlet
    const address=inlet.getX(record.first)
    assert.ok(address>=0,name)
    slots.add(address)
    assert.ok(Math.abs(net.relative[address]-parent)<1e-6)
    let target:Ray|undefined
    for(let i=0;i<indices.count;i+=3){
      const j=indices.getX(i)
      if(j<record.first||j>=record.first+record.count)continue
      const point=(k:number)=>new Vector3().fromBufferAttribute(geometry.attributes.position,indices.getX(i+k))
      const face=new Triangle(point(0),point(1),point(2))
      const normal=face.getNormal(new Vector3())
      if(!normal.lengthSq())continue
      target=new Ray(face.getMidpoint(new Vector3()).addScaledVector(normal,1e-8),normal.negate())
      break
    }
    assert.ok(target)
    const hit=probe(target,net,parts,0,undefined,0)
    assert.equal(hit?.inlet,address,name)
    assert.equal(hit.label,name)
    assert.ok(hit.level!=null&&Math.abs(hit.level-parent)<1e-6)
    const label=reading(net,link.route,vitals(3),{levels},hit)
    assert.ok(label.startsWith('Basilar artery')&&label.endsWith(parent.toFixed(2)+' relative'),label)
    checked++
    assert.ok(Math.abs(net.tracer.getZ(address)-attenuation(parent+product))<1e-6,name)
    assert.ok(Math.abs(net.tracer.getW(address)-product/(parent+product))<1e-6,name)
  }
  assert.equal(checked,30)
  assert.equal(slots.size,1)
  perfuse(net,0,null)
  for(const slot of slots){
    assert.equal(net.tracer.getZ(slot),0)
    assert.equal(net.relative[slot],0)
  }
}

function balance(net:VascularModel){
  const {byId,flows,order}=net.arbor!
  const descendants=new Uint16Array(order.length)
  const terms=net.branches.map(()=>0)
  const parents=new Set(byId.map(({link})=>link.parent))
  const tick=vitals(9.708)
  for(const {record,link}of byId){
    const {route,patch,share}=link
    const edge=net.branches[route]
    assert.equal(record.vein,edge.pool==='vein'||edge.pool==='pulmonary'&&edge.to==='la')
    const visited=new Set<number>()
    let at=patch
    while(at>=0){
      assert.ok(!visited.has(at))
      visited.add(at)
      descendants[at]++
      assert.ok(order[at]<=order[patch])
      const step=byId[at]
      assert.equal(step.link.route,route)
      assert.equal(step.record.vein,record.vein)
      at=step.link.parent
    }
    assert.equal(-1-at,route)
    if(!parents.has(patch))terms[route]+=regionalFlow(edge,tick)*share
  }
  for(const {link}of byId){
    let j=link.patch
    while(j>=0){
      assert.ok(order[link.patch]-order[j]<descendants[j])
      j=byId[j].link.parent
    }
  }
  for(const e of net.branches)if(parents.has(-1-e.index))assert.ok(Math.abs(terms[e.index]-regionalFlow(e,tick))<1e-8,e.name)
  const levels=Float32Array.from(net.branches,(_,i)=>.001*(i+1))
  const products=levels.map(v=>v*.43)
  perfuse(net,tick.seconds,null,{levels,products},tick)
  for(const m of flows){
    const g=m.geometry,a=g.getAttribute('currentAddress')
    assert.equal(a.count,g.getAttribute('position').count)
    for(let i=0;i<a.count;i++){
      const id=a.getY(i),index=a.getX(i)
      assert.ok(index>=net.offsets[id]&&index<=net.offsets[id]+net.pulses[id].length-1)
      assert.ok(Math.abs(net.signal.getY(Math.floor(index))-(1-Math.exp(-2.8*levels[id])))<1e-6)
      assert.ok(Math.abs(net.signal.getX(id)-(1-Math.exp(-2.8*products[id])))<1e-6)
    }
  }
  for(const {index}of net.branches){
    assert.ok(Math.abs(net.signal.getY(index)-.708)<1e-6)
  }
  const first=net.signal.array.slice()
  perfuse(net,tick.seconds+1,null)
  assert.notDeepEqual(net.signal.array,first)
  perfuse(net,tick.seconds,null,{levels,products},tick)
  assert.deepEqual(net.signal.array,first)
}

for(const body of ['female','male']){
  test(body+' peripheral vessels keep their attachments, supply and direction at both resolutions',async()=>{
    let expected:unknown,edges:unknown
    for(const tier of ['anatomy','overview']){
      const id=tier+'-'+body
      const a=await prepare(Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer,id)
      try{
        const network=a.vessels!
        assert.ok(network.arbor)
        const topology=network.arbor.byId.map(({record,link})=>[record.id,record.vein,link.parent,link.route,link.share])
        if(expected)assert.deepEqual(topology,expected)
        expected=topology
        vertebral(network,a.parts)
        balance(network)
        timing(network,a.parts)
        const boundary=geometry(network,a.parts)
        if(edges)assert.deepEqual(boundary,edges)
        edges=boundary
      }finally{a.dispose()}
    }
  })
}

test('equal contacts select the same parent in either search order',()=>{
  const main=-1-edgeIndex('lSub','lHand')
  const items=Array.from({length:5},(_,i)=>({
    i,key:'arteries_arm_l',label:'',vein:false,hepatic:false,branches:[],radius:1,
    tree:[],record:{reconstructed:false,id:String(i)}
  }))
  const joints=[[0,main],[1,main],[2,1],[2,0],[3,1],[3,0],[4,3],[4,2]].map(([from,to])=>({
    from,to,gap:0,start:[0,0,0],end:[0,0,0]
  }))
  const a={items,joints},b={items,joints:joints.slice().reverse()}
  assert.deepEqual(forest(a,b),forest(b,a))
})

test('a shared trunk contact keeps a tributary on its own side at both resolutions',()=>{
  const left=edgeIndex('lConfluence','svc'),right=edgeIndex('rConfluence','svc')
  const items=['Set of anterior intercostal veins','Left musculophrenic vein'].map((label,i)=>({
    i,key:i?'veins_abdomen':'veins_thorax',label,vein:true,hepatic:false,branches:[],radius:1,
    tree:[],record:{reconstructed:false,id:String(i)}
  }))
  const joints=[[0,-1-right],[0,-1-left],[1,0]].map(([from,to])=>({
    from,to,gap:0,start:[0,0,0],end:[0,0,0]
  }))
  const full={items,joints},light={items,joints:joints.slice().reverse()}
  assert.deepEqual(forest(full,light).map(e=>[e.parent,e.route]),[[-1-left,left],[0,left]])
  const separated=joints.map(j=>j.to===-1-left?{...j,gap:2,end:[2,0,0]}:j)
  assert.throws(()=>forest(full,{items,joints:separated}),/Unconnected vascular patches/)
})

test('a nearby descendant cannot supply its own trunk, even through an unnamed branch',()=>{
  const main=-1-edgeIndex('lSub','lHand')
  const items=['tip','','trunk'].map((name,i)=>({
    i,key:'arteries_arm_l',label:name,vein:false,hepatic:false,branches:[],radius:1,
    tree:[{name,ancestors:i===0?['trunk']:[],source:'atlas'}],
    record:{reconstructed:false,id:String(i)}
  }))
  const joints=[[0,main,0],[2,0,0],[1,0,0],[2,1,0],[2,main,11]].map(([from,to,gap])=>({
    from,to,gap,start:[0,0,0],end:[gap,0,0]
  }))
  const network:Reconstruction={items,joints}
  const connections=forest(network,network)
  assert.equal(connections.length,3)
  assert.equal(connections.find(edge=>edge.child===2)?.parent,main)
  assert.equal(connections.find(edge=>edge.child===1)?.parent,0)
})

test('a narrow branch keeps both open rims and the same wall topology when reduced',()=>{
  const points:Vector3[]=[],faces:number[]=[]
  const sides=19
  for(let j=0;j<=18;j++){
    const r=.13+.006*(j-9)**2
    for(let i=0;i<sides;i++){
      const a=2*Math.PI*i/sides
      points.push(new Vector3(r*Math.cos(a),r*Math.sin(a),j*.1))
      if(!j)continue
      const m=(j-1)*sides+i,n=(j-1)*sides+(i+1)%sides
      faces.push(m,n,m+sides,n,n+sides,m+sides)
    }
  }
  const before=topology({points,faces})
  const reduced=decimate({points,faces},before,.04,.11)
  assert.ok(reduced.length<faces.length/2)
  const after=topology({points,faces:reduced})
  assert.ok(compatible(before,after))
  assert.equal(after.boundary,2*sides)
  assert.deepEqual(before.lock,after.lock)
})
