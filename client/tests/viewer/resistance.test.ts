import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { Mesh,MeshBasicMaterial,OrthographicCamera,Vector3 } from 'three'
import { interpret } from '#assistant'
import { resolve } from '#events'
import { session } from '#player'
import { surface,triangles } from '../../scripts/alignment/surface.ts'
import { transitAt } from '../../src/player/transit.ts'
import { splitLimb } from '../../src/simulation/limb.ts'
import { bindingSite } from '../../src/simulation/sites.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { ease,frameCamera } from '../../src/viewer/atlas/journey.ts'
import { geometry,rings } from '../../src/viewer/flow/collar.ts'
import { respiratoryPose } from '../../src/viewer/heart/motion.ts'
import { circuitPath,circuitPose } from '../../src/viewer/medicine/circuit.ts'
import { localCamera } from '../../src/viewer/micro/registration.ts'
import { angstrom } from '../../src/viewer/micro/apical.ts'
import { membraneFrame } from '../../src/viewer/micro/transmembrane.ts'
import { wallTransit } from '../../src/viewer/muscle/arteriole.ts'
import { muscleScale,resistanceRadius } from '../../src/viewer/muscle/connection.ts'
import { cylinder } from '../../src/viewer/muscle/layers.ts'
import { mediaRadius,resistanceVisit } from '../../src/viewer/muscle/resistance.ts'

const load=(id:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer
const receptor=bindingSite('9ZXC')!
const wall=cylinder(resistanceRadius,true)

test('the receptor retains the parent drug and the alternating orientation of all seven helices',()=>{
  const {ids,points,reference,ligand,rotation}=membraneFrame(receptor)
  assert.equal(ids.length,278)
  assert.equal(receptor.count,30)
  assert.equal(points.length,2272)
  assert.equal(receptor.bonds.length,2338)
  assert.ok(Math.abs(rotation.determinant()-1)<1e-10)
  const {helices,source}=receptor.membrane!
  assert.equal(source,'P30556')
  assert.deepEqual(helices.map(row=>row.length),[30,28,27,24,26,29,26])
  for(const [i,ids] of helices.entries()){
    const sign=i%2?-1:1
    assert.ok(points[ids[0]].p.y*sign>6&&points[ids.at(-1)!].p.y*sign< -6)
  }
  for(const [i,p] of reference.entries())assert.ok(p.clone().add(ligand).distanceTo(points[i].p)<1e-10)
})

test('the arteriolar cutaway has two intact rims and no self-intersections',()=>{
  assert.deepEqual(rings(wall).map(ids=>ids.length),[12,12])
  const mesh=new Mesh(geometry(wall),new MeshBasicMaterial())
  const faces=triangles(mesh)
  assert.ok(!faces.some(surface(faces).intersects))
  mesh.geometry.dispose()
  mesh.material.dispose()
})

for(const body of ['female','male'] as const)test(body+' keeps the same forearm wall, blood cells and receptor through replay',async()=>{
  const plan=interpret('Losartan in 30 seconds',body).plan!
  const event=resolve(plan.event),player=session(event,plan)
  const motion=respiratoryPose()
  const start={span:1.97,center:new Vector3(0,.9,0),yaw:.25,pitch:.05,shift:0}
  const camera=new OrthographicCamera()
  const wallLens=localCamera(muscleScale,true),receptorLens=localCamera(angstrom,true)
  for(const level of ['overview','anatomy']){
    const id=level+'-'+body
    const atlas=await prepare(load(id),id)
    try{
      const net=atlas.vessels!
      const {muscle,point,route}=circuitPath(net,'brachial')
      assert.ok(muscle&&muscle.arm&&muscle.side==='l')
      const segment=muscle.afferent.segment
      const {travel,population}=wallTransit(muscle)
      assert.equal(route.at(-1),muscle.supply.branch)
      const arrival=new Vector3()
      point(1,arrival)
      assert.ok(arrival.distanceTo(muscle.supply.p)<1e-8)
      assert.ok(segment.centerline.distanceTo(muscle.inlet.getPointAt(segment.at))<1e-10)
      for(const end of rings(wall)){
        const side=Math.sign(wall.points[end[0]].x)
        const ids:number[]=muscle.tubes[0].edges.get(side)!
        assert.equal(ids.length,end.length)
        const rim=ids.map(i=>new Vector3().fromBufferAttribute(net.fluid.geometry.attributes.position,i))
        for(const i of end){
          const p=wall.points[i].clone().applyMatrix4(segment.world)
          assert.ok(rim.some(q=>q.distanceTo(p)<1e-7))
        }
      }
      function sample(t:number,aspect:number){
        player.seek(t)
        const {medicine,vital}=event.depiction!.sample(player.current())
        const m=medicine!
        motion.update(net,vital.lung.breath)
        const passage=transitAt(m)
        const base=passage?circuitPose(net,start,aspect,passage,{vital}):start
        const field=resistanceVisit(net,base,aspect,m,vital,motion)
        return {m,vital,field,pose:field?.pose??base}
      }
      for(const aspect of [1.5,.488]){
        let last:Vector3|undefined,span=0,readings=0,crossings=0
        const visits=new Set<string>()
        for(let i=1395;i<=2250;i++){
          const t=i/75
          const {m,vital,field,pose}=sample(t,aspect)
          const anchor=new Vector3(0,-Math.sqrt(mediaRadius**2+(field?.delta??0)),0).applyMatrix4(segment.world)
          const relative=pose.center.clone().sub(motion.point(anchor))
          if(last){
            assert.ok(relative.distanceTo(last)<.145*Math.max(span,pose.span),'Camera discontinuity at '+t)
            assert.ok(Math.abs(Math.log(pose.span/span))<.2,'Magnification discontinuity at '+t)
          }
          last=relative
          span=pose.span
          if(!field)continue
          visits.add(m.site)
          assert.ok(field.supply===muscle)
          if(field.weight===1&&i%16===0){
            const clock=travel.clock(splitLimb(muscle,vital))
            const visible=population(clock,field.delta).filter(c=>c.show)
            assert.ok(visible.length>250)
            for(const [j,{p}] of visible.entries()){
              const r=Math.sqrt(resistanceRadius**2+field.delta*(1-ease(Math.abs(p.x),129,321)))
              assert.ok(Math.hypot(p.y,p.z)<r-3.8)
              for(let k=j+1;k<visible.length&&visible[k].p.x<p.x+7.6;k++)assert.ok(p.distanceTo(visible[k].p)>7.6)
            }
            readings++
          }
          const mount=field.molecular
          if(!mount)continue
          assert.ok(new Vector3().setFromMatrixPosition(mount.world).distanceTo(anchor)<1e-13)
          if(mount.weight>0)assert.equal(field.weight,1)
          if(mount.weight>0&&mount.weight<1){
            frameCamera(camera,pose,aspect,4)
            const target=motion.point(mount.marker.clone().applyMatrix4(mount.world)).project(camera)
            const a=wallLens.align(camera,field.segment,motion)
            const b=receptorLens.align(camera,mount,motion)
            const wallMarker=a.bend(field.marker!.clone()).project(a.camera)
            const atom=b.bend(mount.marker.clone()).project(b.camera)
            for(const p of [wallMarker,atom])assert.ok(600*Math.hypot(aspect*(p.x-target.x),p.y-target.y)<.25)
            crossings++
          }
        }
        assert.deepEqual([...visits],['artery','binding','pressure','body'])
        assert.ok(readings>15&&crossings>10)
        const [a,b]=event.depiction!.sections.binding
        const receptorTime=player.cut.seconds*(a+.954*(b-a))
        const pose=sample(receptorTime,aspect).pose
        assert.ok(pose.span<4e-9)
        sample(player.cut.seconds*event.depiction!.sections.pressure[1],aspect)
        sample(player.cut.seconds*event.depiction!.sections.artery[0],aspect)
        assert.deepEqual(sample(receptorTime,aspect).pose,pose)
      }
    }finally{atlas.dispose()}
  }
})
