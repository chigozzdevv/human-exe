import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Mesh,Vector3,type BufferGeometry } from 'three'
import { prepare,type Anatomy } from '../../src/viewer/atlas/assets.ts'
import { decodeChest,type Chest } from '../../src/viewer/chest/fit.ts'
import { smallerAirways } from '../../src/viewer/chest/branches.ts'
import { unpack } from '../../src/viewer/gut/format.ts'

import { outerShell,surface,triangles } from '../../scripts/alignment/surface.ts'
import { swallowingEnvelope } from '../../scripts/neural/space.ts'
import { network as nerveNetwork } from '../../src/viewer/neural/paths.ts'
import { seed } from '../../src/viewer/flow/particles.ts'
import { deadSpace } from '../../src/simulation/respiration.ts'

const bytes=(id:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer

type Layer={name:string,geometry:BufferGeometry}

function clearance(layers:Layer[],chest:Chest){
  const hull=surface(layers.flatMap(({geometry})=>triangles(new Mesh(geometry))))
  const p=new Vector3(),q=new Vector3(),normal=new Vector3()
  assert.ok(hull.inside(p.copy(chest.flow.fork.to.p).multiplyScalar(1000)))
  for(const s of chest.flow.sections){
    const a=s.from.p,b=s.to.p,radius=1000*s.limit
    const length=1000*a.distanceTo(b)
    // The distance to a wall can fall by at most the distance travelled from the midpoint.
    function verify(t:number,half:number){
      const margin=half*length
      p.lerpVectors(a,b,t).multiplyScalar(1000)
      const gap=hull.nearest(p,q,normal,radius+margin+.001)
      if(gap>radius+margin)return
      if(gap<=radius||margin<.0001)assert.fail(s.zone+' tracer reaches a wall at '+p.toArray())
      verify(t-half*.5,half*.5)
      verify(t+half*.5,half*.5)
    }
    verify(.5,.5)
  }
}

function transport(chest:Chest){
  const {flow,sides}=chest
  const close=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-8)
  const p=new Vector3(),q=new Vector3()
  const remaining=new Map(flow.sections.map(s=>[s,s.share]))
  close(flow.sections[0].share,1)
  for(const link of flow.sections){
    if(link.previous){
      assert.equal(link.previous.to,link.from)
      assert.equal(link.previous.end,link.start)
      remaining.set(link.previous,remaining.get(link.previous)!-link.share)
    }else assert.equal(link,flow.sections[0])
    assert.ok(link.from.limit<=link.limit&&link.to.limit<=link.limit)
    assert.ok(link.share>0&&link.end>link.start&&link.ml>0)
    close((link.end-link.start)*link.share,link.ml*flow.scale)
  }
  const leaves=flow.terminals
  assert.equal(leaves.length,sides.reduce((sum,u)=>sum+u.branches.filter(b=>b.terminal).length+1,0))
  for(const leaf of leaves)remaining.set(leaf.last,remaining.get(leaf.last)!-leaf.share)
  for(const r of remaining.values())close(r,0)
  close(leaves.reduce((sum,t)=>sum+t.last.end*t.share,0),deadSpace)
  const total=sides.reduce((n,s)=>n+s.volume,0)
  for(const unit of sides){
    const {stream,airway,side,distal}=unit
    close(leaves.filter(t=>t.root.side===side).reduce((x,t)=>x+t.share,0),unit.volume/total)
    assert.equal(stream.terminal.root,airway)
    assert.equal(stream.start,flow.outlets.get(airway)!.end)
    const path=flow.trail(stream.terminal)
    close(path.capacity,stream.start+stream.span)
    let last=-1
    for(let i=0;i<=128;i++){
      const at=stream.start+stream.span*i/128
      const u=stream.distance(at)
      assert.ok(u>last)
      last=u
      path.sample(at,p)
      distal.getPointAt(u,q)
      assert.ok(p.distanceTo(q)<.000002)
    }
    close(last,1)
  }
  for(let i=0;i<256;i++){
    const at=2300+500*seed(i)
    const state=flow.point(i,at,p,true)
    flow.point(i,at+200,q,true)
    assert.deepEqual(flow.point(i,at,q,true),state)
    assert.ok(p.equals(q))
  }
}

function fit(model:Anatomy,chest:Chest){
  const oral=chest.surfaces.find(s=>s.key==='oral')!
  const windpipe=chest.surfaces.find(s=>s.key==='bronchi')!
  const wall=surface(triangles(new Mesh(windpipe.geometry)))
  const graph=nerveNetwork(model.vessels!.body)
  const p=new Vector3(),q=new Vector3(),normal=new Vector3()
  const contacts=graph.fibres.filter(f=>f.kind==='pulmonary')
  assert.ok(contacts.length)
  for(const f of contacts){
    p.fromArray(graph.nodes.get(f.to)!)
    assert.ok(wall.nearest(p,q,normal)<.001)
  }
  const tube=model.parts.get('esophagus')!
  const expanded=swallowingEnvelope(model.digestive!).map(p=>p.multiplyScalar(1000))
  const faces=[...triangles(new Mesh(oral.geometry)),...triangles(tube),...triangles(tube,expanded)]
  const tongue=surface(triangles(model.parts.get('tongue')!))
  const skin=surface(outerShell(triangles(model.parts.get('skin')!)))
  assert.equal(faces.findIndex(tongue.intersects),-1)
  assert.equal(faces.findIndex(skin.intersects),-1)
}

function network(surfaces:Layer[]){
  const connections=new Map<string,Map<string,number>>()
  const tips=new Set<number>()
  const names:string[]=[]
  let euler=0
  const parent:number[]=[]
  function group(i:number){
    while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}
    return i
  }
  for(const {name,geometry:g}of surfaces){
    const p=g.attributes.position,n=p.count
    const edges=new Set<number>()
    const faces=g.index!.array
    const local=new Int32Array(n).fill(-1)
    let used=0
    function node(j:number){
      if(local[j]<0){
        local[j]=names.length
        parent.push(names.length)
        names.push(name)
        used++
      }
      return local[j]
    }
    for(let i=0;i<faces.length;i++){
      const a=faces[i],b=faces[i%3===2?i-2:i+1]
      if(a===b||a>=n||b>=n)assert.fail(name+' has an invalid edge')
      const x=group(node(a)),y=group(node(b))
      if(x!==y)parent[y]=x
      if(edges.delete(b*n+a))continue
      if(edges.has(a*n+b))assert.fail(name+' has inconsistent face winding')
      edges.add(a*n+b)
    }
    euler+=used-(faces.length/3+edges.size)/2
    const id=(i:number)=>p.getX(i)+'/'+p.getY(i)+'/'+p.getZ(i)
    for(const j of edges){
      const x=Math.floor(j/n),y=j%n
      const a=id(x),b=id(y)
      const reverse=connections.get(b)
      if(reverse?.has(a)){
        parent[group(local[x])]=group(reverse.get(a)!)
        reverse.delete(a)
        continue
      }
      if(!connections.has(a))connections.set(a,new Map())
      const map=connections.get(a)!
      assert.ok(!map.has(b),name+' duplicates a rim edge')
      map.set(b,local[x])
    }
  }
  const mouth=[...connections.values()].flatMap(row=>Array.from(row.values()))
  for(const i of mouth)tips.add(group(i))
  assert.equal(mouth.length,24,'Only the mouth may remain open')
  assert.ok(mouth.every(i=>names[i]==='oral'))
  assert.equal(tips.size,1)
  const root=group(mouth[0])
  for(let i=0;i<parent.length;i++)if(group(i)!==root)assert.fail('Detached geometry in '+names[i])
  assert.equal(euler,1,'The airway wall must have one outlet and no shortcuts')
}

for(const body of ['female','male'])test(body+' has one open airway from the mouth to every respiratory branch at both detail levels',async()=>{
  const id='anatomy-'+body
  const a=await prepare(bytes(id),id,unpack(bytes('tract')))
  const chest=await decodeChest(bytes('chest-'+body),a)
  try{
    transport(chest)
    fit(a,chest)
    const main=chest.surfaces.filter(({key})=>['bronchi','trachea','oral'].includes(key))
      .map(({geometry,key:name})=>({name,geometry}))
    assert.equal(main.length,3)
    for(const unit of chest.sides)main.push({name:unit.side+' duct',geometry:unit.duct.physical})
    for(const far of [true,false]){
      const trees=chest.sides.map(s=>({name:s.side,geometry:smallerAirways(s.branches,far)}))
      const layers=[...main,...trees]
      try{
        network(layers)
        clearance(layers,chest)
      }finally{for(const g of trees)g.geometry.dispose()}
    }
  }finally{chest.dispose();a.dispose()}
})
