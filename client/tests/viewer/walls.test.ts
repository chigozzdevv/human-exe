import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import test from 'node:test'
import { Box3,Ray,Triangle,Vector3 } from 'three'
import { surface,triangles,vertices } from '../../scripts/alignment/surface.ts'
import { prepare,type Anatomy } from '../../src/viewer/atlas/assets.ts'
import { probe,reading } from '../../src/viewer/flow/pick.ts'
import { perfuse } from '../../src/viewer/flow/streams.ts'
import { wallAt,type WallRegion } from '../../src/viewer/flow/walls.ts'
import { cardiacOrigin,chestPoint } from '../../src/viewer/heart/motion.ts'
import { posture,posePoint } from '../../src/viewer/muscle/joints.ts'
import { regionalFlow } from '../../src/simulation/perfusion.ts'
import { station } from '../../src/simulation/regional.ts'
import { vitals } from '../../src/simulation/vitals.ts'

function inspect(a:Anatomy){
  const walls=new Map<string,{vein:boolean,box:Box3,faces:Triangle[]}>()
  const arms=surface(['clavicle','humerus','forearm'].flatMap(key=>
    ['l','r'].flatMap(side=>triangles(a.parts.get(key+'_'+side)!))))
  assert.ok(!triangles(a.vessels!.fluid).some(arms.intersects),a.id+' main vessel crosses an arm bone')
  for(const mesh of a.vessels!.arbor!.grafts)
    assert.ok(!triangles(mesh).some(arms.intersects),a.id+' vascular link crosses an arm bone')
  let restored=0
  for(const [key,part] of a.parts){
    const g=part.geometry
    const regions:WallRegion[]|undefined=g.userData.regions
    if(!regions)continue
    const points=vertices(part),indices=g.index!.array
    const face=new Triangle()
    for(let i=0;i<indices.length;i+=3){
      face.set(points[indices[i]],points[indices[i+1]],points[indices[i+2]])
      if(arms.intersects(face))assert.fail(a.id+' '+key+' crosses an arm bone at '+face.a.toArray())
    }
    let cursor=0,n=0
    for(const r of regions){
      if(r.restored)restored++
      assert.equal(r.first,n)
      assert.equal(wallAt(part,r.first),r)
      assert.equal(wallAt(part,r.first+r.count-1),r)
      if(r.label){
        if(a.id.endsWith('female'))assert.doesNotMatch(r.label,/penis|testicul/i)
        if(key==='pulmonary_vessels')assert.doesNotMatch(r.label,/renal/i)
      }
      assert.equal(g.attributes.supply.getX(n),Number(r.vein===(key==='pulmonary_vessels')))
      n+=r.count
      if(r.reconstructed){
        assert.ok(r.label&&r.length>0&&r.count>0&&!walls.has(r.id))
        const faces:Triangle[]=[],edges=new Set<number>()
        const edge=(x:number,y:number)=>{
          const k=(x-r.first)*r.count+y-r.first
          assert.ok(x>=r.first&&x<n&&x!==y&&!edges.has(k),r.id)
          edges.add(k)
        }
        for(let i=cursor;i<cursor+r.length;i+=3){
          const x=indices[i],y=indices[i+1],z=indices[i+2]
          edge(x,y)
          edge(y,z)
          edge(z,x)
          faces.push(new Triangle(points[x],points[y],points[z]))
        }
        for(const k of edges)assert.ok(edges.has(k%r.count*r.count+Math.floor(k/r.count)),r.id+' open rim')
        walls.set(r.id,{vein:r.vein,box:new Box3().setFromPoints(points.slice(r.first,n)),faces})
      }
      cursor+=r.length
    }
    assert.equal(cursor,indices.length)
    assert.equal(n,points.length)
  }
  assert.equal(restored,a.id.endsWith('female')?625:639)
  assert.equal(walls.size,14)
  const contact=new Map<string,Set<string>>()
  for(const [name,part]of walls){
    const shell=surface(part.faces)
    assert.ok(!part.faces.some(shell.intersects),name+' folds')
    const joins=new Set<string>()
    for(const [other,q]of walls){
      if(name===other||!q.box.intersectsBox(part.box)||!q.faces.some(shell.intersects))continue
      assert.equal(part.vein,q.vein,name+' crosses '+other)
      joins.add(other)
    }
    contact.set(name,joins)
  }
  for(const [trunk,...branches]of [
    ['FJ3413+FJ3411+FJ3427','FJ3417','FJ3479+FJ2216','FJ3483+FJ1682M'],
    ['FJ3417','FJ3579+FJ2268','FJ3564+FJ1682'],
    ['FJ3645','FJ3482','FJ3583'],
    ['FJ3482','FJ3485','FJ2217+FJ3486'],
    ['FJ3583','FJ3585','FJ2269+FJ3587'],
  ])for(const branch of branches)assert.ok(contact.get(trunk)?.has(branch),trunk+' to '+branch)
  return contact
}

for(const body of ['female','male'] as const){
  test(body+' named arteries and veins retain their closures, junctions and supply across detail levels',async()=>{
    let first:ReturnType<typeof inspect>|undefined
    for(const tier of ['anatomy','overview']){
      const id=tier+'-'+body
      const a=await prepare(Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer,id)
      try{
        const joins=inspect(a)
        if(first)assert.deepEqual(joins,first)
        first=joins
        const net=a.vessels!
        assert.ok(net.branches.flatMap(b=>b.stations).filter(s=>s.wall).length>2400)
        const leg={hip:-.281,knee:.617,activation:.72}
        const sample=vitals(.46),origin=cardiacOrigin(net)
        const pose=posture(body,{l:leg,r:leg,effort:1,phase:0})
        const source={levels:new Float32Array(net.branches.length).fill(.5),gradient:new Float32Array(net.branches.length).fill(.4)}
        perfuse(net,sample.seconds,null,source,sample)
        for(const b of net.branches.filter(b=>b.to==='lCarotid'||b.to==='rCarotid'||b.from==='gut'&&b.to==='portal')){
          for(const t of [.12,.41,.6,.86]){
            const p=new Vector3()
            b.sample(t,p)
            const ray=new Ray(p,new Vector3(0,0,1))
            const hit=probe(ray,net,a.parts,0,undefined,0)
            assert.equal(hit?.route,b.index)
            assert.ok(hit?.level!=null&&Math.abs(hit.level-station(.5,.4,t))<.015,b.name+' at '+t)
          }
        }
        for(const b of net.branches.filter(b=>b.to==='lCarotid'||b.to==='rCarotid'||b.from==='rFoot'&&b.to==='rAnkle')){
          const p=new Vector3()
          b.sample(.41,p)
          const q=posePoint(chestPoint(p,origin,.85,new Vector3()),pose,'vessels')
          if(b.from==='rFoot')assert.ok(q.distanceTo(p)>.02)
          const ray=new Ray(q.add(new Vector3(0,0,1)),new Vector3(0,0,-1))
          const hit=probe(ray,net,a.parts,.85,pose,.0001)
          assert.equal(hit?.route,b.index,b.name)
          assert.ok(hit?.level!=null&&hit.level>.09&&hit.level<.91,b.name+' local value '+hit?.level)
          assert.ok(reading(net,b.index,sample,source,hit).endsWith(hit.level.toFixed(2)+' relative'))
          assert.ok(!reading(net,b.index,sample,{...source,unavailable:true},hit).includes('relative'))
          const flow=60*regionalFlow(b,sample)
          assert.ok(reading(net,b.index,sample).includes(Math.round(flow).toLocaleString('en-US')+' mL/min'))
        }
      }finally{a.dispose()}
    }
  })
}
