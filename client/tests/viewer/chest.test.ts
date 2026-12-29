import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Mesh, OrthographicCamera, Vector3 } from 'three'
import { surface,triangles } from '../../scripts/alignment/surface.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { decodeChest, installChest, pulmonaryFrame } from '../../src/viewer/chest/fit.ts'
import { smallerAirways } from '../../src/viewer/chest/branches.ts'
import { capillaries } from '../../src/viewer/chest/capillaries.ts'
import { breathing, cellAngle, chestPose } from '../../src/viewer/chest/index.ts'
import { alveolus } from '../../src/viewer/chest/alveolus.ts'
import { microscope } from '../../src/viewer/microscope.ts'
import { unpack } from '../../src/viewer/gut/format.ts'
import { frameCamera } from '../../src/viewer/atlas/journey.ts'
import { cardiacOrigin, chestPoint } from '../../src/viewer/heart/motion.ts'
import { interpret } from '#assistant'
import { resolve } from '#events'
import { session } from '#player'
import { models } from '../../src/simulation/circulation.ts'
import { passed, regionalFlow } from '../../src/simulation/perfusion.ts'
import { traceWave } from '../../src/simulation/respiration.ts'
import type { RecordedRun } from '../../src/simulation/types.ts'

const bytes=(id:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer
const near=(n:number,target:number,epsilon=1e-8)=>assert.ok(Math.abs(n-target)<=epsilon,n+' ≠ '+target)

test('the camera keeps the same side of a cell when the capillary turns across the lens',()=>{
  const pose={center:new Vector3(0,4,7),span:.000055,pitch:0,yaw:0,shift:0}
  let last:Vector3|undefined
  const camera=new OrthographicCamera()
  for(let i=-100;i<=100;i++){
    const axis=new Vector3(1,.13,i*.004).normalize()
    const shot=cellAngle(pose,axis,1)
    assert.equal(shot.center,pose.center)
    assert.equal(shot.span,pose.span)
    assert.equal(cellAngle(pose,axis,0),pose)
    frameCamera(camera,shot,.48,1)
    const direction=camera.getWorldDirection(new Vector3())
    near(direction.dot(axis),.65)
    if(last)assert.ok(last.angleTo(direction)<.005)
    last=direction
  }
})

test('alveolar supply crosses one balanced capillary bed and returns to the same pulmonary vein',()=>{
  const {joints,edges,pressure,inlet,outlet,route}=capillaries()
  const flux=new Float64Array(joints.length)
  for(const {a,b,flow} of edges) {
    assert.ok(pressure[a]>=pressure[b] && flow>=0)
    flux[a]-=flow
    flux[b]+=flow
  }
  flux.forEach((n,i)=>near(n,i===inlet?-1:i===outlet?1:0))
  const seen=new Set<number>()
  for(let i=0;i<500;i++) {
    const sample=route(i)
    assert.equal(sample.ids[0],inlet)
    assert.equal(sample.ids.at(-1),outlet)
    assert.equal(sample.ids.length,new Set(sample.ids).size)
    near(sample.point(0,new Vector3()).x,-142)
    near(sample.point(1,new Vector3()).x,142)
    for(const k of sample.ids)seen.add(k)
  }
  assert.ok(seen.size>joints.length*.9)
})

for(const body of ['female','male'] as const) test(body+' airway, gas interface and pulmonary return stay attached over a breath',async()=>{
  const {plan}=interpret('Deep breathing in 10 seconds',body)
  assert.ok(plan)
  const event=resolve(plan.event)
  const playback=session(event,plan)
  const lens=microscope(),camera=new OrthographicCamera()
  const p=new Vector3(),q=new Vector3(),base={center:p.clone(),span:1.8,shift:0,yaw:0,pitch:0}
  const sac=alveolus()
  const targets=new Map<string,Vector3>()
  try {
    for(const level of ['overview-','anatomy-']) {
      const id=level+body
      const a=await prepare(bytes(id),id,unpack(bytes('tract')))
      const chest=await decodeChest(bytes('chest-'+body),a)
      const layer=breathing(chest,a)
      try {
        installChest(a,chest)
        const core=cardiacOrigin(a.vessels!)
        const stem=chest.airways[0].markers.slice(0,chest.common)
        assert.ok(stem.length>=100)
        const throat=a.digestive!.swallow.getPoints(270)
        for(const m of stem) assert.ok(throat.every(v=>v.distanceTo(m)>.017))
        assert.equal(chest.airways.length,body==='female'?65:80)
        const {flow}=chest
        for(const airway of chest.airways) {
          const streams=flow.terminals.filter(t=>t.branch&&t.root===airway)
          const tips=chest.sides.flatMap(v=>v.branches.filter(b=>b.terminal&&b.root===airway))
          assert.ok(tips.length)
          assert.equal(streams.length,tips.length)
          for(const seed of [0,.29,.78,.9999]){
            const path=flow.trail(streams[Math.floor(seed*streams.length)])
            path.sample(0,p)
            near(p.distanceTo(a.digestive!.swallow.getPoint(0)),0)
            path.sample(flow.neck.end,p)
            near(p.distanceTo(stem[0]),0)
            path.sample(flow.fork.end,p)
            near(p.distanceTo(stem.at(-1)!),0)
            path.sample(flow.outlets.get(airway)!.end,p)
            near(p.distanceTo(airway.markers.at(-1)!),0)
            assert.ok(path.sample(path.capacity,p)>0)
            near(p.distanceTo(tips[Math.floor(seed*tips.length)].b),0)
          }
          for(let i=0;i<stem.length;i++)near(airway.markers[i].distanceTo(stem[i]),0)
          assert.ok(airway.path.getLength()>.12)
        }
        near(chest.oral!.getPointAt(0).distanceTo(a.digestive!.swallow.getPointAt(0)),0)
        near(chest.oral!.getPointAt(1).distanceTo(stem[0]),0)
        for(const side of chest.sides) {
          const fine=smallerAirways(side.branches)
          const far=smallerAirways(side.branches,true)
          assert.ok(far.index!.count<.6*fine.index!.count)
          for(const g of [fine,far]){
            assert.ok(g.attributes.position.array.every(Number.isFinite))
            assert.ok(g.attributes.normal.array.every(Number.isFinite))
            g.dispose()
          }
          const roots=side.branches.filter(v=>v.parent===-1)
          assert.equal(roots.length,chest.airways.filter(r=>r.side===side.side).length)
          for(const [i,branch] of side.branches.entries()) {
            assert.ok(branch.parent<i)
            assert.ok(branch.radius>branch.tip && branch.tip>0)
            assert.ok(branch.a.distanceTo(branch.b)>0)
            assert.equal(branch.root.side,side.side)
            assert.equal(branch.a,branch.parent<0?branch.root.markers.at(-1):side.branches[branch.parent].b)
            if(branch.terminal)assert.ok(side.lungs.containsPoint(branch.b))
          }
          const {site,airway,bed,distal,feeder,returnPath,frame}=side
          assert.ok(side.lungs.containsPoint(site))
          const tissue=chest.surfaces.find(s=>s.key==='lung_'+side.side[0])!.geometry
          const lobe=new Mesh(tissue)
          const hull=surface(triangles(lobe))
          const position=site.clone().multiplyScalar(1000)
          assert.ok(hull.inside(position))
          assert.ok(hull.nearest(position,p,q)>6)
          const sample=new Vector3()
          for(const root of roots) {
            sample.copy(root.a).multiplyScalar(1000)
            assert.ok(hull.inside(sample),id+' terminal bronchus '+root.root.name)
            assert.ok(hull.nearest(sample,p,q)>1,id+' distal wall clearance')
          }
          for(const path of [distal,feeder,returnPath])for(const v of path.getSpacedPoints(120)){
            sample.copy(v).multiplyScalar(1000)
            assert.ok(hull.inside(sample),id+' acinar connection '+side.side)
          }
          for(let i=0;i<=100;i++) {
            bed.sample(i/100,sample)
            assert.ok(hull.inside(sample.multiplyScalar(1000)),id+' pulmonary bed '+side.side+' at '+i)
          }
          if(targets.has(side.side))near(targets.get(side.side)!.distanceTo(site),0)
          targets.set(side.side,site)
          for(const m of [lobe.material].flat())m.dispose()
          assert.ok(a.bounds.get('lung_'+side.side.charAt(0))!.containsPoint(site))
          near(distal.getPointAt(0).distanceTo(airway.markers.at(-1)!),0)
          assert.ok(distal.getPointAt(1).distanceTo(site)<.000125)
          bed.sample(.29,p)
          near(feeder.getPointAt(0).distanceTo(p),0)
          bed.sample(.72,q)
          near(returnPath.getPointAt(1).distanceTo(q),0)
          near(feeder.getPointAt(1).distanceTo(p.set(-142,0,0).applyMatrix4(frame)),0)
          near(returnPath.getPointAt(0).distanceTo(p.set(142,0,0).applyMatrix4(frame)),0)
        }
        const site=chest.sides[1]
        sac.attach(site)
        for(const t of [0,.9,2.2,4.92,5.14,5.57,6.86,7.85,8.4,9.4,10]) {
          playback.seek(t)
          const sample=event.depiction!.sample(playback.current())
          const frame=pulmonaryFrame(site,core,sample.vital)
          const pose=chestPose(a,base,.58,sample,chest,sac.focal)
          assert.ok(Number.isFinite(pose.span) && pose.span>0)
          frameCamera(camera,pose,.58,4)
          const local=lens.mount(camera,frame)
          const cell=sac.track(t/10)
          const registered=sac.register(cell,sample.vital,frame,camera)
          near(cell.position.clone().applyMatrix4(registered.transform).length(),0)
          const projection=frame.clone().premultiply(camera.matrixWorldInverse)
          const direction=cell.axis.clone().transformDirection(projection)
          near(registered.axis.clone().transformDirection(registered.transform).distanceTo(direction),0)
          const vertices=registered.wall.attributes.position
          for(let i=0;i<vertices.count;i+=659){
            const wall=new Vector3().fromBufferAttribute(vertices,i)
            const relative=wall.clone().applyMatrix4(projection).sub(cell.position.clone().applyMatrix4(projection))
            relative.divideScalar(frame.getMaxScaleOnAxis())
            near(wall.applyMatrix4(registered.transform).distanceTo(relative),0,1e-6)
          }
          const reference=chestPoint(site.site,core,sample.vital.lung.breath,p)
          near(reference.distanceTo(q.setFromMatrixPosition(frame)),0)
          for(const pos of [sac.focal,new Vector3(-142,0,0),new Vector3(142,0,0)]) {
            const macro=p.copy(pos).applyMatrix4(frame).project(camera)
            const micro=q.copy(pos).project(local)
            near(macro.x,micro.x,1e-7)
            near(macro.y,micro.y,1e-7)
          }
        }
      } finally {layer.dispose();a.dispose()}
    }
  } finally {sac.dispose()}
})

for(const [id,index] of [['breath',0],['cough',0],['exercise',0],['exercise',1]] as const) {
  test(id+' trace '+index+' preserves source samples, total perfusion and both gas balances',()=>{
    const run=resolve(id,index).model() as RecordedRun
    const at=traceWave(run)!
    const initial=at(0)
    const volume=run.fields.find(f=>f.name==='Lung volume')
    const demand=run.fields.find(f=>f.name==='Oxygen use')
    const pulse=run.fields.find(f=>f.name==='Heart rate')
    for(const [i,t] of run.time.entries()) {
      const state=at(t)
      const {heart,lung,work}=state
      if(pulse) near(heart.rate,pulse.values[i]!)
      if(demand) near(work!.demand,demand.values[i]!)
      if(volume) {
        near(lung.volume,volume.values[i]!)
        if(i>0) {
          const start=run.time[i-1]
          near(at((start+t)/2).lung.airflow*(t-start),volume.values[i]!-volume.values[i-1]!,1e-6)
        }
      }
      for(const name of ['oxygen','carbon'] as const) {
        const gas=lung[name]
        near(gas.total-initial.lung[name].total,gas.inspired-gas.expired-gas.used,1e-6)
      }
      const rates=new Map<string,number>(),totals=new Map<string,number>()
      for(const edge of models.female) {
        const add=(m:Map<string,number>,amount:number)=>{
          m.set(edge.from,(m.get(edge.from)??0)-amount)
          m.set(edge.to,(m.get(edge.to)??0)+amount)
        }
        add(rates,regionalFlow(edge,state))
        add(totals,passed(edge,state))
      }
      for(const n of [...rates.values(),...totals.values()]) near(n,0)
    }
    assert.deepEqual(at(0),initial)
  })
}
