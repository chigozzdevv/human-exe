import test from 'node:test'
import assert from 'node:assert/strict'
import { InstancedMesh,Matrix4,MeshBasicMaterial,OrthographicCamera,PerspectiveCamera,Quaternion,Scene,SphereGeometry,Vector3,type Camera,Group,type WebGLRenderer } from 'three'
import { library,resolve } from '#events'
import { session } from '#player'
import { planFor, execute } from '#assistant'
import { coordinates } from '../../src/viewer/molecular/atoms.ts'
import { captureLigand,registerLigand,releaseCamera } from '../../src/viewer/molecular/isolation.ts'
import { specimenBasis,specimenLayout } from '../../src/viewer/molecular/solution.ts'
import { inspection } from '../../src/viewer/molecular/inspection.ts'

function screen(camera:Camera,p:Vector3){
  camera.updateMatrixWorld()
  const {x,y}=p.clone().project(camera)
  return [x,y]
}

test('every deposited atom keeps its screen position through isolation at both aspect ratios',()=>{
  const visited=new Set<string>()
  let atoms=0
  for(const [id,entry]of library)for(const i of entry.tracks.keys())for(const {model}of resolve(id,i).specimens??[]){
    const key=model.deposit?.source
    if(!key||visited.has(key))continue
    visited.add(key)
    const basis=specimenBasis(model)
    const points=coordinates(model)
    const time=visited.size*.451
    const turn=new Quaternion()
    specimenLayout(1,time,(_,__,q)=>turn.copy(q),1)
    const pose=basis.positions.map(p=>p.clone().multiply(basis.size).applyQuaternion(turn))
    const raw=basis.rawFromSpecimen(time)
    for(const [i,p]of pose.entries())assert.ok(p.clone().applyMatrix4(raw).distanceTo(points[i])<1e-9,key)
    for(const aspect of [.47,1.61]){
      const target=new PerspectiveCamera(35,aspect)
      const distance=11.1/(Math.min(1,aspect)*2*Math.tan(35*Math.PI/360))
      target.rotation.set(-.14,.22,-.09,'YXZ')
      target.position.set(0,0,distance).applyQuaternion(target.quaternion)
      target.zoom=1.36
      target.setViewOffset(aspect,1,.08,-.13,aspect,1)
      for(const parallel of [true,false]){
        const unit=parallel?.0001:1
        const half=16*unit
        const camera=parallel?new OrthographicCamera(-half*aspect,half*aspect,half,-half,.01,1e3):new PerspectiveCamera(35,aspect,.002,500)
        camera.position.set(-.11,.09,1).multiplyScalar(parallel?3:60)
        camera.lookAt(0,0,0)
        camera.rotateZ(.17)
        camera.zoom=1.28
        camera.setViewOffset(aspect,1,-.06,.11,aspect,1)
        camera.updateMatrixWorld()
        const parent=new Matrix4().makeRotationY(.58).multiply(new Matrix4().makeRotationX(time))
        parent.scale(new Vector3(unit,unit,unit)).setPosition(1.5*unit,2.2*unit,-.42*unit)
        const source={eye:camera.matrixWorldInverse.clone().multiply(parent),projection:camera.projectionMatrix}
        const initial=releaseCamera(source,raw,target,distance,0)!
        const final=releaseCamera(source,raw,target,distance,1)!
        for(const [j,p]of points.entries()){
          const before=screen(camera,p.clone().applyMatrix4(parent))
          const start=screen(initial.camera,pose[j])
          const finish=screen(final.camera,pose[j])
          const after=screen(target,pose[j])
          for(const k of [0,1]){
            assert.ok(Math.abs(before[k]-start[k])<1e-8,key+' '+j+' handoff '+(before[k]-start[k]))
            assert.ok(Math.abs(finish[k]-after[k])<1e-8,key+' '+j+' final '+(finish[k]-after[k]))
          }
        }
      }
    }
    atoms+=points.length
  }
  assert.ok(visited.size>20&&atoms>500)
})

test('registration requires the same source, atom count and reference hash in the visible frame',()=>{
  const renderer={} as WebGLRenderer
  const model=resolve('coffee',0).specimens!.find(s=>s.model.deposit)!.model
  const source={id:model.deposit!.source,sha256:model.sha256,count:model.atoms.length}
  const path=new Matrix4().makeRotationX(.5)
  const camera=new PerspectiveCamera(),scene=new Scene()
  const geometry=new SphereGeometry(),material=new MeshBasicMaterial()
  const mesh=new InstancedMesh(geometry,material,source.count)
  const draw=()=>mesh.onBeforeRender(renderer,scene,camera,geometry,material,new Group())
  try{
    registerLigand(mesh,source,path)
    assert.deepEqual(captureLigand(renderer,model,draw)?.eye,path)
    assert.equal(captureLigand(renderer,model,()=>{}),undefined)
    for(const change of [{id:'other'},{count:source.count+1},{sha256:''}]){
      registerLigand(mesh,{...source,...change},path)
      assert.equal(captureLigand(renderer,model,draw),undefined)
    }
  }finally{mesh.dispose();geometry.dispose();material.dispose()}
})

test('a bound selection returns through the original registered protein on both bodies',()=>{
  for(const body of ['female','male']as const)for(const [id,entry]of library)for(const i of entry.tracks.keys()){
    const p=session(resolve(id,i),planFor({ event: id, selection: i }, body))
    p.seek(p.cut.seconds*.29)
    const shot=()=>{
      const frame=p.current()
      return {frame,observation:p.event.depiction?.sample(frame),tracer:p.event.journey?.sample(frame)}
    }
    const original=shot()
    const places=p.event.depiction?.guide?.(body).places??p.event.views
    let covered=false
    for(const view of Object.keys(places).filter(k=>/^(protein\d*|binding|receptor|adenosine|cyp)$/.test(k))){
      p.inspect(view)
      const host=shot()
      execute(p, { op: 'bound' }, 0)
      const detail=shot()
      p.restore()
      if(!detail.frame.solute)continue
      const lens=inspection()
      lens.select(host,detail)
      assert.equal(lens.sample(0,false)?.pair,'extract')
      for(let n=1;n<19;n++)lens.sample(n*62,false)
      lens.select(detail,shot())
      const reverse=lens.sample(1200,false)!
      assert.equal(reverse.pair,'extract')
      assert.equal(reverse.base,host)
      assert.equal(reverse.entering,false)
      let matched=false
      for(let n=1;n<90;n++){
        const step=lens.sample(1200+n*62,false)
        if(!step)break
        assert.equal(step.base.frame.source,original.frame.source)
        if(step.pair)continue
        assert.equal(step.target.shot,host)
        matched=true
      }
      assert.ok(matched)
      covered=true
    }
    assert.ok(covered,id+' '+body+' '+i)
  }
})
