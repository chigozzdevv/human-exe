import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Mesh,OrthographicCamera, Vector3 } from 'three'
import { surface,triangles,outerShell } from '../../scripts/alignment/surface.ts'
import { taper } from '../../src/viewer/flow/taper.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { frameCamera } from '../../src/viewer/atlas/journey.ts'
import { microscope } from '../../src/viewer/microscope.ts'
import { surfaceFit,skinPose } from '../../src/viewer/skin/fit.ts'
import { dermalLoop } from '../../src/viewer/skin/plexus.ts'
import { cutaneous } from '../../src/viewer/skin/index.ts'
import { readings } from '../../src/simulation/physiology.ts'
import { library,find,resolve } from '#events'
import { transports } from '#data'
import { interpret,reply } from '#assistant'
import { session } from '#player'

const len=(a:Vector3,b:Vector3)=>assert.ok(a.distanceTo(b)<1e-7)
for(const sex of ['female','male'])test(sex+' skin surface, gland supply, dermal loops and vein share a frame',async()=>{
  const lens=microscope(),camera=new OrthographicCamera()
  const base={center:new Vector3(),span:1.85,yaw:0,pitch:0,shift:0}
  const network=dermalLoop()
  for(const tier of ['overview','anatomy']) {
    const id=tier+'-'+sex
    const p=new Vector3()
    const a=await prepare(Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer,id)
    try {
      const skin=surface(outerShell(triangles(a.parts.get('skin')!)))
      const structures=[...a.parts].filter(([name])=>/^(femur|forearm|pelvis|ribs|humerus|lower_leg)/.test(name)&&!name.includes('muscle'))
        .map(([name,mesh])=>({name,wall:surface(triangles(mesh))}))
      for(const thigh of [false,true]){
        const site=surfaceFit(a,thigh)
        const tissue=cutaneous(site)
        assert.ok(site.site.distanceTo(site.anchor)>.01)
        assert.ok(site.site.distanceTo(site.anchor)<.116)
        const {arterial,venous,frame}=site
        assert.ok(Math.abs(site.outline(0))<.01)
        for(let y=-32000;y<=32000;y+=31)assert.ok(Math.abs(site.outline(y))<5000)
        const walls=[taper(site.inlet,t=>38e-6+.00064*(1-t)**1.54,128,13,2.6),
          taper(site.outlet,t=>38e-6+.00069*t**1.54,128,13,-2.6)]
        for(const shell of walls){
          const faces=triangles(new Mesh(shell))
          assert.equal(faces.some(t=>skin.intersects(t)),false,'skin')
          for(const {name,wall}of structures)assert.equal(faces.some(t=>wall.intersects(t)),false,name)
          shell.dispose()
        }
        arterial.branch.sample(arterial.t,p)
        len(p,site.inlet.getPointAt(0))
        venous.branch.sample(venous.t,p)
        len(p,site.outlet.getPointAt(1))
        len(site.inlet.getPointAt(1),network.origin.clone().applyMatrix4(frame))
        len(site.outlet.getPointAt(0),network.exit.clone().applyMatrix4(frame))
        for(const {path} of network.bed) {
          len(network.feed.getPoint(1),path.getPoint(0))
          len(network.drain.getPoint(0),path.getPoint(1))
        }
        for(const path of network.branches){
          len(path.getPoint(0),network.origin)
          len(path.getPoint(1),network.exit)
          for(let i=0;i<=60;i++) {
            const v=path.getPointAt(i/60)
            assert.ok(v.x<=-2200&&v.x>=-3020)
            assert.ok(v.y<420&&v.y>=-420)
          }
        }
        for(const phase of [.13,.25,.5,.78,.96]) {
          const pose=skinPose(base,.55,{kind:thigh?'injection':'patch',phase},site)
          frameCamera(camera,pose,.55,4)
          const local=lens.mount(camera,frame,17000)
          for(const point of [network.origin,network.exit,network.bed[3].middle]){
            const u=point.clone().applyMatrix4(frame).project(camera)
            const v=point.clone().project(local)
            assert.ok(Math.abs(u.x-v.x)+Math.abs(u.y-v.y)<1e-7)
          }
        }
        tissue.dispose()
      }
    }finally{a.dispose()}
  }
})

test('physiology profiles match the source identity, clock, interventions and gaps',()=>{
  const runs:Record<string,number>={}
  for(const {id,tracks} of library.values()){
    const d=find(id)
    if(d.kind!=='recorded'||!d.recording||!Object.hasOwn(transports[d.recording]??{},'profiles'))continue
    for(const i of tracks.keys()){
      const run=resolve(id,i).model()
      assert.ok(run.track)
      const signals=readings(run,d.recording,id,i)
      const {profile}=signals
      assert.throws(()=>readings(run,d.recording!,id,i+1))
      assert.throws(()=>signals.sample(run.horizon+.1))
      for(const t of run.time)assert.ok(profile.time.includes(t))
      for(const [k,f] of Object.entries(profile.series)) {
        const gap=f.values.findIndex(x=>x===null)
        if(gap>0) assert.equal(signals.sample((profile.time[gap-1]+profile.time[gap])/2).at[k],null)
        if(f.integral && f.integral!=='oxygen'&&f.integral!=='carbon')
          assert.ok(f.values.every((v,i,a)=>!i||v!>=a[i-1]!))
      }
      runs[id]=(runs[id]??0)+1
    }
  }
  assert.deepEqual(runs,{
    'standard-meal':1,water:1,'water-with-sodium':1,exercise:2,breath:2,altitude:1,
    'cold-water':1,cough:1,stress:1,'fluid-loss':1,
  })
})

test('exposure, transport and interrupted playback follow the original source seconds',()=>{
  function open(id:string) {
    const plan=interpret(id,'male').plan!
    const event=resolve(plan.event)
    const p=session(event,plan)
    const at=(t:number)=>{
      p.seek(p.cut.seek(t))
      return event.depiction!.sample(p.current())
    }
    return {at,p}
  }
  const high=open('High altitude')
  assert.equal(high.at(50).physiology!.at.ambient,760)
  const intake=high.at(50.02)
  assert.equal(intake.physiology!.at.ambient,525)
  assert.ok(intake.vital.measured!.oxygen!<0)
  assert.equal(high.at(950).vital.measured!.saturation,.913)
  const cold=open('Cold water')
  assert.equal(cold.at(50).surface?.contact,false)
  assert.equal(cold.at(50.02).surface?.contact,true)
  assert.equal(cold.at(3650.02).surface?.contact,false)
  const skin=cold.at(500)
  assert.equal(skin.surface?.sweat,undefined)
  assert.ok(skin.surface!.skin!<skin.surface!.core!)
  const fluid=open('sweating')
  const early=fluid.at(46)
  const end=fluid.at(14520)
  assert.ok(Math.abs(end.surface!.released!-256.85674674)<1e-6)
  assert.ok(end.surface!.perfused!>early.surface!.perfused!)
  assert.deepEqual(fluid.at(46),early)
  assert.match(reply(fluid.p,'Show me the sweat gland',0),/whole-body/i)
  const cough=open('cough')
  assert.equal(cough.at(31).vital.lung.airflow,-5464.1)
})

test('the subcutaneous display follows its own input separately from circulating material',()=>{
  for(const id of ['liraglutide','semaglutide','regular-human-insulin','tirzepatide']){
    const p=session(resolve(id),interpret(id,'female').plan!)
    const d=p.event.depiction!
    const [start,end]=d.sections.skin
    let last=0
    for(let i=0;i<=100;i++){
      p.seek(30*(start+(end-start)*i/100))
      const sample=d.sample(p.current())
      const depot=sample.surface!
      assert.equal(depot.kind,'injection')
      assert.ok(depot.released!>=last&&depot.released!<1,id)
      assert.ok(depot.rate!>=0&&depot.rate!<=1)
      last=depot.released!
      p.inspect('skin')
      const held=d.sample(p.current())
      assert.equal(held.surface!.released,last)
      assert.deepEqual(held.colorant,sample.colorant)
      p.restore()
    }
    assert.ok(last>.05)
    p.seek(0)
    p.inspect('skin')
    const initial=d.sample(p.current())
    assert.equal(initial.surface!.released,0)
    if(id==='semaglutide'||id==='liraglutide')assert.ok(initial.surface!.concentration!>0)
  }
})
