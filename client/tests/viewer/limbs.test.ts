import assert from 'node:assert/strict'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { Vector3, Mesh } from 'three'
import { planFor, execute } from '#assistant'
import { session } from '#player'
import { resolve } from '#events'
import { outerShell, surface, triangles, vertices } from '../../scripts/alignment/surface.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { decodeMuscle } from '../../src/viewer/muscle/fit.ts'
import { bedWall } from '../../src/viewer/muscle/lumen.ts'
import { strain } from '../../src/viewer/muscle/contraction.ts'
import { posture,posePoint } from '../../src/viewer/muscle/joints.ts'
import { capillaryBed } from '../../src/viewer/muscle/fibre.ts'
import { circulation } from '../../src/viewer/muscle/bed.ts'
import { contract } from '../../src/viewer/muscle/index.ts'
import { muscleSample } from '../../src/viewer/muscle/lens.ts'
import { splitLimb } from '../../src/simulation/limb.ts'

const unpack=(name:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+name+'.bin.gz'))).buffer
const near=(a:number,b:number,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,a+' ≠ '+b)

for(const body of ['female','male'] as const) {
  test(body+' fitted limbs and tissue supply stay inside their skin at both resolutions',async()=>{
    const high=await prepare(unpack('anatomy-'+body),'anatomy-'+body)
    const low=await prepare(unpack('overview-'+body),'overview-'+body)
    const highShell=surface(outerShell(triangles(high.parts.get('skin')!)))
    const paths=capillaryBed()
    const plan=planFor({ event: 'exercise' }, body)
    const event=resolve(plan.event)
    const player=session(event,plan)
    const landmarks:Vector3[]=[]
    try {
      for(const a of [high,low]){
        const reference=a===high||body==='male'?highShell:surface(outerShell(triangles(a.parts.get('skin')!)))
        const fit=JSON.parse(gunzipSync(readFileSync('../studio/assets/alignment/'+a.id+'.json.gz')).toString())
        for(const k of Object.keys(fit.shifts)) {
          const mesh=a.parts.get(k)!
          const points=vertices(mesh)
          assert.ok(points.every(reference.inside),a.id+' '+k+' vertices')
          assert.ok(triangles(mesh,points).every(t=>!reference.intersects(t)),a.id+' '+k+' faces')
        }
        const muscle=await decodeMuscle(unpack('muscle-'+body),a)
        try {
          for(const [i,unit] of muscle.all.entries()) {
            if(a===high)landmarks.push(unit.site)
            else near(landmarks[i].distanceTo(unit.site),0)
            assert.ok(unit.depth>.01)
            for(const g of unit.walls) {
              const mesh=new Mesh(g)
              assert.ok(vertices(mesh).every(reference.inside),unit.key)
              for(const material of [mesh.material].flat())material.dispose()
            }
            for(const line of [unit.inlet,unit.outlet])for(const p of line.getPoints(120))assert.ok(reference.inside(p.multiplyScalar(1000)))
            const {transit,tubes,base}=unit
            const {fluid,labels}=a.vessels!
            const dist=fluid.geometry.attributes.position
            const rims=bedWall().rims
            assert.ok(a.vessels!.muscles.includes(transit.unit))
            assert.ok(transit.cells.length<8192)
            assert.equal(new Set(transit.cells.map(c=>c.route)).size,39)
            for(const [i,tube] of tubes.entries()){
              for(let j=tube.start;j<tube.end;j+=3)assert.equal(labels[j/3],unit.bed.index)
              const ends=new Set(Array.from(fluid.geometry.index!.array.slice(tube.end-72,tube.end)))
              for(const id of rims[i]){
                assert.ok(ends.has(base+id))
                const point=bedWall().points[id].clone().applyMatrix4(unit.frame)
                near(point.distanceTo(new Vector3().fromBufferAttribute(dist,base+id)),0,1.3e-7)
              }
            }
            const flow=strain()
            const p=new Vector3(),v=new Vector3(),q=new Vector3()
            const clock=new Map<number,number>()
            const from=new Vector3(),to=from.clone()
            unit.supply.branch.sample(unit.supply.t,from)
            unit.drain.branch.sample(unit.drain.t,to)
            near(unit.inlet.getPointAt(0).distanceTo(from),0)
            near(unit.outlet.getPointAt(1).distanceTo(to),0)
            const axis=new Vector3(0,1,0).transformDirection(unit.frame)
            for(const t of [0,8,16.4,20.8,25.77,27,30,20.8,0]) {
              player.seek(t)
              const reading=event.depiction!.sample(player.current())
              const {vital,effort}=reading
              const exchange=splitLimb(unit,vital,effort?.load)
              const {input,local,distal,oxygen,carbon,uptake,release,returned,length,radius}=exchange
              flow.update(a.vessels!.muscles,vital,effort?.load)
              const tick=transit.clock(exchange)
              if(clock.has(t))near(tick,clock.get(t)!)
              clock.set(t,tick)
              const pose=posture(body,vital.stride)
              const mount=pose&&!unit.arm?pose.thigh(unit.side).multiply(unit.frame):unit.frame
              if(!unit.arm)for(const aspect of [.47,1.6]){
                const base={center:unit.site,span:.41,yaw:.22,pitch:0,shift:0}
                const sample=muscleSample(base,aspect,unit,reading,1,1,pose)
                const point=sample.center.clone().applyMatrix4(mount.clone().invert()).divide(new Vector3(radius,length,radius))
                const {core}=circulation()
                near(point.distanceTo(core.path.getPointAt(.5))-core.radius,1.72,1e-7)
                assert.ok(Math.abs(point.x)<6)
                assert.ok(sample.span<.000006)
              }
              for(let i=0;i<transit.cells.length;i+=53){
                const phase=transit.position(i,tick)
                const r=transit.local(i,phase,p,v)
                if(!r)continue
                q.copy(p).applyMatrix4(unit.frame)
                const expected=p.multiply(new Vector3(radius,length,radius)).applyMatrix4(mount)
                flow.move(q)
                if(pose&&!unit.arm)posePoint(q,pose,'supply',q)
                near(q.distanceTo(expected),0,1e-7)
              }
              near(local+distal,input)
              near(paths.reduce((q,l)=>q+l.fraction*local,0),local)
              near(length*radius**2,1)
              near(local*oxygen-uptake,local*returned.oxygen)
              near(local*carbon+release,local*returned.carbon)
              for(const lane of paths)for(const k of [0,1]){
                const correct=lane.path.getPointAt(k).multiply(new Vector3(radius,length,radius)).applyMatrix4(unit.frame)
                const outer=k===0?unit.inlet.getPointAt(1):unit.outlet.getPointAt(0)
                near(contract(outer,unit,exchange,axis).distanceTo(correct),0)
              }
            }
          }
        } finally {muscle.dispose()}
      }
    } finally {high.dispose();low.dispose()}
  })

  test(body+' recovery keeps oxygen use above rest after mechanical work has stopped',()=>{
    const plan=planFor({ event: 'exercise' }, body)
    const e=resolve(plan.event)
    const p=session(e,plan)
    const at=(time:number)=>{
      p.seek(p.cut.seek(time))
      return e.depiction!.sample(p.current())
    }
    const rest=at(0),active=at(1720),recovery=at(1920)
    assert.equal(recovery.effort!.load,0)
    assert.ok(active.effort!.load!>0 && active.vital.work!.use>recovery.vital.work!.use)
    assert.ok(recovery.vital.work!.use>rest.vital.work!.use)
    assert.equal(at(2130).vital.heart.rate.toFixed(2),'105.83')
    assert.deepEqual(at(1720),active)
    for(const target of ['alveolus','forearm','muscle','fibre']){
      execute(p, { op: 'inspect', target }, 0)
      assert.ok(p.current().inspecting)
      near(p.current().source,1720)
      p.restore()
    }
    execute(p, { op: 'replay', target: 'fibre', rate: .5 }, 1)
    assert.equal(p.current().clip?.chapter,'fibre')
    assert.equal(p.current().rate,.5)
    const resumed=session(e,plan,p.snapshot())
    assert.deepEqual(resumed.current().clip,p.current().clip)
    resumed.restore()
    near(resumed.current().source,1720)
    assert.equal(resumed.current().inspecting,false)
  })
}
