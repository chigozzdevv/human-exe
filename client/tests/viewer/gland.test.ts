import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { OrthographicCamera,Vector3 } from 'three'
import { surface } from '../../scripts/alignment/surface.ts'
import { topology } from '../../scripts/walls/decimate.ts'
import { facets } from '../../scripts/walls/restore.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { frameCamera } from '../../src/viewer/atlas/journey.ts'
import { meshData,rings } from '../../src/viewer/flow/collar.ts'
import { molecular } from '../../src/viewer/gland/apical.ts'
import { angstrom,contact } from '../../src/viewer/micro/apical.ts'
import { protein } from '../../src/viewer/gland/protein.ts'
import { passage } from '../../src/viewer/gland/passage.ts'
import { supply } from '../../src/viewer/gland/join.ts'
import { corpus,lining,micron } from '../../src/viewer/gland/site.ts'
import { transit } from '../../src/viewer/gland/transit.ts'
import { vessels } from '../../src/viewer/gland/vessels.ts'
import { visit } from '../../src/viewer/gland/visit.ts'
import { unpack } from '../../src/viewer/gut/format.ts'
import { respiratoryPose } from '../../src/viewer/heart/motion.ts'
import { localCamera } from '../../src/viewer/micro/registration.ts'

const load=(key:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+key+'.bin.gz'))).buffer
const scaffold=unpack(load('tract'))
const keyOf=(p:Vector3)=>p.toArray().join(',')

test('the wild-type reference retains both chains and the deposited Cys813 sulfur',()=>{
  const {points,basis,site,ids,sulfur}=protein()
  assert.equal(points.length,9834)
  assert.equal(ids.length,1258)
  assert.equal(points.filter(a=>a.beta).length,2175)
  assert.equal(points.filter(a=>a.cys).length,6)
  assert.ok(points[sulfur].cys&&points[sulfur].type===3)
  assert.ok(Math.abs(basis.determinant()-1)<1e-10)
  assert.ok(site.y>8&&site.y<22)
  assert.ok(site.clone().applyMatrix4(basis).distanceTo(new Vector3(187.178,-41.572,53.714))<.009)
})

test('gastric perfusion conserves arterial supply at every split and confluence',()=>{
  const bed=vessels()
  const balance=new Float64Array(bed.nodes.length)
  for(const {a,b,path,flow} of bed.branches){
    assert.ok(bed.pressure[a]>bed.pressure[b]&&flow>0)
    assert.ok(path.getPoint(0).distanceTo(bed.nodes[a])<1e-9)
    assert.ok(path.getPoint(1).distanceTo(bed.nodes[b])<1e-9)
    balance[a]+=flow
    balance[b]-=flow
  }
  for(const [i,value] of balance.entries())
    assert.ok(Math.abs(value-(i===0?1:i===bed.outlet?-1:0))<1e-7)
  for(let i=0;i<=100;i++){
    let node=0,count=0
    while(node!==bed.outlet){
      node=bed.choose(node,i/100)
      assert.ok(++count<=bed.nodes.length)
    }
  }
})

for(const body of ['female','male'])for(const tier of ['anatomy','overview']){
  const id=tier+'-'+body
  test(id+' joins the ascending capillaries and collecting venule to the moving stomach',async()=>{
    const atlas=await prepare(load(id),id,scaffold)
    const tr=atlas.digestive!,net=atlas.vessels!
    const unit=corpus(tr),rest=unit.world.clone()
    const bed=vessels(),field=lining(unit,bed)
    const connector=supply(unit,bed,net)
    const {vessel,first,branches,flex}=connector
    try {
      const data=meshData(vessel)
      const {points,index:faces}=data
      const geometry={points,faces}
      assert.equal(rings(data).length,2)
      const {chi,pinch,reverse}=topology(geometry)
      assert.deepEqual([chi,pinch,reverse],[-12,0,0])
      const table=new Map(points.slice(first).map(v=>[keyOf(v),v]))
      const all=facets(geometry)
      const stems=all.filter(t=>t.a.y< -774||t.b.y< -774||t.c.y< -774)
      for(const [i,b] of branches.entries()){
        assert.equal(b.record.vein,i===1)
        const wall=meshData(b.wall)
        assert.equal(wall.points.filter(p=>table.has(keyOf(p))).length,b.rim.length)
        const shared=wall.points.map(p=>table.get(keyOf(p))??p)
        const parent=surface(facets({points:shared,faces:wall.index}))
        assert.ok(!stems.some(parent.intersects))
      }
      const paths=transit(bed,connector)
      assert.ok(Math.abs(paths.reduce((sum,k)=>sum+k.share,0)-1)<1e-8)
      for(const line of bed.branches) {
        const flow=paths.filter(path=>path.steps.some(v=>v.line===line)).reduce((sum,k)=>sum+k.share,0)
        assert.ok(Math.abs(line.flow-flow)<1e-7)
      }
      field.update(0)
      connector.update()
      const hull=surface(all.slice())
      const v=new Vector3()
      if(tier==='anatomy'){
        assert.ok(!all.some(hull.intersects))
        for(const route of paths){
          assert.ok(route.locate(0,v)>0&&v.distanceTo(branches[0].end)<1e-7)
          assert.ok(route.locate(route.duration,v)>0&&v.distanceTo(branches[1].end)<1e-7)
          for(const {start,end} of route.steps)for(let i=0;i<=24;i++){
            const t=start+(end-start)*i/24
            assert.ok(route.locate(t,v,t,.77,3.8)>0)
            assert.ok(hull.inside(v),'Parcel outside gastric vessel at '+t)
          }
        }
      }
      const {storage}=tr
      for(const ml of [0,18,240,650,1050]){
        field.update(ml)
        connector.update()
        storage.fill(ml)
        const body=points.map(p=>flex(p.clone()).applyMatrix4(unit.world).multiplyScalar(1000))
        for(const b of branches)for(const rim of b.rim){
          const current=flex(rim.clone()).applyMatrix4(unit.world)
          assert.ok(current.distanceTo(rim.clone().applyMatrix4(rest))<1e-9)
        }
        const stomach=surface(facets({
          points:storage.moved.map(p=>p.clone().multiplyScalar(1000)),faces:storage.index,
        }))
        const check=facets({points:body,faces})
        assert.ok(!stomach.inside(body[0])&&!check.some(stomach.intersects),'Gastric wall at '+ml+' mL')
        if(tier==='anatomy'){
          const mobile=check.filter((_,i)=>faces[i*3]>=first)
          assert.ok(!mobile.some(surface(mobile.slice()).intersects))
        }
      }
      const {tracks,follow,illuminate}=passage(net,connector,rest)
      for(const [i,track] of tracks.entries()){
        const {branch,point,chain}=track
        assert.equal(branch.from,i?'portal':'abdomen')
        assert.equal(chain.at(-1)!.patch,branches[i].link.patch)
        const ids=chain.map(c=>net.arbor!.byId[c.patch].record.id)
        assert.deepEqual(ids,i?['FJ1853','FJ3500']:['FJ1846','FJ3499'])
        const marked=illuminate(!!i,1)
        assert.equal(marked.patch,branches[i].link.patch)
        assert.equal(marked.light.findIndex(v=>v>1),track.branch.index)
        assert.ok(illuminate(!!i,0).light.every(v=>v===1))
        assert.ok(point(0,v).distanceTo(branch.stations[0].p)<1e-8)
        assert.ok(point(1,v).distanceTo(branches[i].end.clone().applyMatrix4(rest))<1e-8)
        for(let j=0;j<chain.length;j++){
          const {atParent}=chain[j]
          assert.ok(track.points[track.turns[j]].distanceTo(v.fromArray(atParent).multiplyScalar(.001))<.002)
        }
      }
      const focus=molecular(field.site)
      const marker=contact(field.site,'gastric')
      const pump=localCamera(angstrom,true)
      const lens=localCamera(micron,true)
      const camera=new OrthographicCamera(),motion=respiratoryPose()
      for(const ratio of [.487,1.5])for(const breath of [-1,0,.79,3.65]){
        motion.update(net,breath)
        const base={center:motion.point(unit.center),span:.11,yaw:.17,pitch:.12,shift:0}
        for(const t of [.57,.607,.644]){
          const pose=visit(unit,bed,field,connector,base,t,ratio,motion,18,{microscope:focus})
          const target=pose.pump!
          assert.equal(pose.wall.weight,1)
          assert.ok(target.weight>.5)
          frameCamera(camera,pose.pose,ratio,4)
          const eye=pump.align(camera,target,motion)
          const here=motion.point(marker.center.clone().applyMatrix4(field.site.world)).project(camera)
          const pixel=eye.bend(new Vector3()).project(eye.camera)
          assert.ok(600*Math.hypot(ratio*(pixel.x-here.x),pixel.y-here.y)<.25)
        }
        for(const back of [false,true]){
          const landing=follow(base,back,back?0:1,ratio,motion)
          const position=tracks[Number(back)].point(1,v)
          assert.ok(landing.center.distanceTo(motion.point(position))<1e-8)
          const section=visit(unit,bed,field,connector,landing,back?1:0,ratio,motion,18,{microscope:focus})
          assert.ok(section.pose.center.distanceTo(landing.center)<1e-8)
        }
        let distance=Infinity
        for(const t of [.16,.2,.24,.28,.31]){
          const inset=(u:number)=>visit(unit,bed,field,connector,base,u,ratio,motion,18,{surface:true})
          const arriving=inset(t)
          const returning=inset(1-t/1.47)
          const remaining=arriving.pose.center.distanceTo(motion.point(field.site.center))
          assert.ok(remaining<distance&&remaining<.00035)
          distance=remaining
          assert.equal(arriving.weight,1)
          assert.ok(arriving.pose.center.distanceTo(returning.pose.center)<1e-8)
          assert.ok(Math.abs(arriving.pose.span-returning.pose.span)<1e-8)
        }
        for(const t of [0,.14,.22,.32,.41,.517,.68,.773,.87,.93,1]){
          const {pose,wall,weight}=visit(unit,bed,field,connector,base,t,ratio,motion,18)
          if(!t||t===1){
            assert.equal(weight,0)
            assert.ok(pose.center.distanceTo(base.center)<1e-8)
            assert.equal(pose.span,base.span)
            continue
          }
          frameCamera(camera,pose,ratio,4)
          const site=wall.weight?field.site:unit
          const aligned=lens.align(camera,site,motion)
          const target=t<.27||t>.8?flex(branches[Number(t>.5)].path.getPointAt(.17)):
            field.site.blood[32].clone().applyMatrix4(field.site.world).applyMatrix4(unit.local)
          const world=target.applyMatrix4(unit.world)
          const expected=motion.point(world).project(camera)
          const actual=aligned.bend(world.applyMatrix4(site.local)).project(aligned.camera)
          const pixels=600*Math.hypot(ratio*(actual.x-expected.x),actual.y-expected.y)
          assert.ok(pixels<.25,'Misregistered epithelium at '+t+' by '+pixels+' px')
        }
      }
    }finally{
      vessel.dispose()
      for(const b of branches)b.wall.dispose()
      atlas.dispose()
    }
  })
}
