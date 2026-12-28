import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  Box3,Mesh,OrthographicCamera,PlaneGeometry,Scene,TorusGeometry,Vector3,Vector4,WebGLRenderTarget,type WebGLRenderer,
} from 'three'
import { chestMargin,chestPoint } from '../../src/viewer/heart/motion.ts'
import { finish } from '../../src/viewer/chest/tissue.ts'
import { visibility } from '../../src/viewer/visibility.ts'
import { resolution } from '../../src/viewer/atlas/resolution.ts'
import { prime } from '../../src/viewer/atlas/prime.ts'
import { column } from '../../src/viewer/flow/routes.ts'
import { objective } from '../../src/viewer/micro/lens.ts'
import { dynamicNormals } from '../../src/viewer/normals.ts'

test('fading airway layers respect solid tissue without occluding the next branch',()=>{
  const bounds=new Box3(new Vector3(),new Vector3(.2,.1,.15))
  for(const type of [0,1,2,3,6,7]){
    const layer=finish(type,new Vector3(),bounds)
    assert.equal(layer.transparent,true)
    assert.equal(layer.depthTest,true)
    assert.equal(layer.depthWrite,type===1||type===7)
    layer.dispose()
  }
})

test('deformed tissue matches Three.js area weighted normals, including a collapsed edge',()=>{
  const surface=new TorusGeometry(.004,.0008,28,46)
  const update=dynamicNormals(surface)
  const normals=surface.getAttribute('normal')
  for(let frame=0;frame<8;frame++){
    const p=surface.getAttribute('position')
    for(let j=0;j<p.count;j++)p.setY(j,p.getY(j)+.00006*Math.sin(j*3.7+frame))
    if(frame===4)p.setXYZ(1,p.getX(0),p.getY(0),p.getZ(0))
    const reference=surface.clone()
    reference.computeVertexNormals()
    const expected=reference.getAttribute('normal')
    update()
    assert.equal(surface.getAttribute('normal'),normals)
    for(let j=0;j<normals.array.length;j++)assert.ok(Math.abs(normals.array[j]-expected.array[j])<1e-6)
    reference.dispose()
  }
  surface.dispose()
})

test('column sampling advances by volume through both sharp and nearly cylindrical tapers',()=>{
  for(const r of [.000044,.002,.003,.003000000001,.021]){
    const s=.003
    const path=column([{p:new Vector3(),radius:r},{p:new Vector3(.024,0,0),radius:s}])
    const point=new Vector3()
    for(let i=0;i<=128;i++){
      const t=i/128
      const at=path.stationAt(t)
      const radius=path.sample(t,point)
      const volume=at*(r*r+r*radius+radius*radius)/(r*r+r*s+s*s)
      assert.ok(Math.abs(volume-t)<1e-12)
      assert.equal(radius,path.sampleAt(at,point))
      assert.equal(point.x,at*.024)
    }
  }
})

test('a shader failure restores the active target, scissor and hidden anatomy',()=>{
  const scene=new Scene(),part=new Mesh(),camera=new OrthographicCamera()
  scene.add(part)
  part.visible=false
  const old=new WebGLRenderTarget()
  let active:WebGLRenderTarget|null=old
  const clip=new Vector4(7,8,100,150)
  let scissor=false,renders=0
  const renderer={
    getRenderTarget:()=>active,setRenderTarget:(out:WebGLRenderTarget|null)=>{active=out},
    getScissorTest:()=>scissor,setScissorTest:(next:boolean)=>{scissor=next},
    getScissor:(v:Vector4)=>v.copy(clip),
    setScissor:(x:Vector4|number,y:number,w:number,h:number)=>typeof x==='number'?clip.set(x,y,w,h):clip.copy(x),
    render(){
      renders++
      assert.ok(part.visible&&!part.frustumCulled)
      if(!active){
        assert.ok(scissor&&clip.z===0&&clip.w===0)
        throw Error('Unavailable program')
      }
    },
  } as unknown as WebGLRenderer
  assert.throws(()=>prime(renderer,scene,camera,'both'),/Unavailable program/)
  assert.equal(active,old)
  assert.equal(renders,2)
  assert.deepEqual(clip.toArray(),[7,8,100,150])
  assert.ok(!scissor&&!part.visible&&part.frustumCulled)
  old.dispose()
})

test('microscopic scenes share storage per renderer until the last scene releases it',()=>{
  const a=objective(),b=objective(),scene=new Scene(),camera=new OrthographicCamera()
  function screen(){
    const targets=new Set<WebGLRenderTarget>()
    const renderer={
      domElement:{width:920,height:560},
      setRenderTarget:(t:WebGLRenderTarget|null)=>{if(t)targets.add(t)},
      render(){},
    } as unknown as WebGLRenderer
    return {renderer,targets}
  }
  const first=screen(),second=screen()
  a.draw(first.renderer,null,scene,camera,100,30)
  b.draw(first.renderer,null,scene,camera,48,23)
  assert.equal(first.targets.size,1)
  const [buffer]=first.targets
  let disposed=0
  buffer.addEventListener('dispose',()=>disposed++)
  a.draw(second.renderer,null,scene,camera,8,4)
  assert.ok(second.targets.size===1&&!second.targets.has(buffer))
  assert.equal(disposed,0)
  b.dispose()
  b.dispose()
  assert.equal(disposed,1)
  a.dispose()
})

test('a cropped frame retains moving faces in original order through rotation and restores the picking mesh',()=>{
  for(const segments of [112,284]){
    const mesh=new Mesh(new PlaneGeometry(.55,.6,segments,segments))
    const material=mesh.material,geometry=mesh.geometry
    const p=geometry.attributes.position
    const index=geometry.index!,indices=index.array.slice()
    const crop=visibility(),center=new Vector3(-.03,1.29,.018)
    const camera=new OrthographicCamera(-.032,.032,.034,-.034,.02,4)
    const v=new Vector3()
    let reduced=0
    for(let i=0;i<14;i++){
      const breath=1.78*Math.cos(.98*i)
      const aim=center.clone().add(new Vector3(.026*Math.sin(i),.19*Math.cos(i*.87),0))
      camera.position.copy(aim).add(new Vector3(.7*Math.sin(.44*i),-.23,1))
      camera.lookAt(aim)
      camera.updateMatrixWorld()
      mesh.position.copy(center)
      mesh.rotation.set(-.09,.3*i,-.18*i)
      mesh.updateMatrixWorld()
      crop.frame(camera)
      crop.clip(mesh,chestMargin(breath))
      try{
        const visible=new Uint8Array(index.count)
        if(Array.isArray(mesh.material)){
          let limit=0
          for(const {start,count} of geometry.groups){
            assert.ok(start>=limit&&start%3===0&&count>0&&count%3===0&&start+count<=index.count)
            visible.fill(1,start,start+count)
            limit=start+count
          }
          reduced++
        }else visible.fill(1)
        const inside=new Uint8Array(p.count)
        for(let i=0;i<p.count;i++){
          v.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld)
          chestPoint(v,center,breath,v).project(camera)
          if(Math.abs(v.x)<=1&&Math.abs(v.y)<=1)inside[i]=1
        }
        for(let i=0;i<indices.length;i++){
          if(inside[indices[i]])assert.ok(visible[i])
        }
      } finally {crop.restore()}
      assert.equal(mesh.material,material)
      assert.equal(mesh.geometry,geometry)
      assert.equal(geometry.groups.length,0)
    }
    assert.ok(reduced>=6)
    assert.deepEqual(index.array,indices)
    for(const m of [mesh.material].flat())m.dispose()
    mesh.geometry.dispose()
  }
})

test('playback adapts to sustained misses while inspection returns to full detail',()=>{
  const display=resolution()
  const next=(dt:number,playing=true)=>display.ratio(1080,720,2,dt,playing,false,false)
  const initial=next(1/60)
  next(.099)
  for(let i=0;i<34;i++)assert.equal(next(1/60),initial)
  for(let i=0;i<60;i++)next(1/30)
  assert.equal(next(1/30),1)
  assert.equal(display.preview,false)
  for(let i=0;i<24;i++)next(.12)
  assert.equal(next(.12),.7)
  assert.equal(display.preview,true)
  assert.equal(next(.12,false),1.55)
  for(let i=0;i<340;i++)next(1/60)
  assert.ok(next(1/60)>.7)
  for(let i=0;i<2100;i++)next(1/60)
  assert.equal(next(1/60),1.36)
  for(const [w,h]of [[1640,900],[1280,720],[3840,2160]]) {
    assert.ok(display.ratio(w,h,2,1/60,true,false,false)**2*w*h<=1740001)
    assert.ok(display.ratio(w,h,2,1/60,false,false,false)**2*w*h<=2750001)
  }
})
