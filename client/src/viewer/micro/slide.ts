import {
  CatmullRomCurve3, Color, InstancedMesh, Mesh, Object3D, OrthographicCamera, PerspectiveCamera, Scene, ShaderMaterial,
  SphereGeometry, TubeGeometry, Vector3, type BufferGeometry, type WebGLRenderer,type WebGLRenderTarget,
} from 'three'
import type { Frame } from '#player'
import { frameCamera,type Framing } from '../atlas/journey.ts'
import { membrane as surface, type SurfaceDetail } from './membrane.ts'
import { objective } from './lens.ts'
import { scatter } from '../flow/particles.ts'

type Focus=(eye:PerspectiveCamera,distance:number)=>{camera:PerspectiveCamera|OrthographicCamera,height:number,distance:number}|undefined

export const point=(x=0,y=0,z=0)=>new Vector3(x,y,z)
export function slide(background:number,optics=false,aperture=1) {
  const lens=optics?objective():undefined
  const scene=new Scene()
  const camera=new PerspectiveCamera(35,1,.2,1800)
  scene.background=new Color(background)
  const near={value:30},range={value:160}
  const sphere=new SphereGeometry(1,19,13)
  const geometries=new Set<BufferGeometry>([sphere])
  const materials=new Set<ShaderMaterial>()
  function membrane(tint:number,ripple=.1,alpha=1,frequency=1,detail?:SurfaceDetail) {
    const m=surface(scene.background as Color,near,range,tint,ripple,alpha,frequency,detail)
    materials.add(m)
    return m
  }
  function put(g:BufferGeometry,m:ShaderMaterial,shared=false) {
    if(!shared)geometries.add(g)
    const mesh=new Mesh(g,m)
    scene.add(mesh)
    return mesh
  }
  function line(coords:Vector3[],radius:number,material:ShaderMaterial,steps=48,sides=14) {
    const path=new CatmullRomCurve3(coords)
    path.arcLengthDivisions=Math.max(200,coords.length*2)
    const mesh=put(new TubeGeometry(path,steps,radius,sides),material)
    return {mesh,path}
  }
  function group(count:number,m:ShaderMaterial,g:BufferGeometry=sphere) {
    geometries.add(g)
    const mesh=new InstancedMesh(g,m,count)
    mesh.frustumCulled=false
    const o=new Object3D(),c=new Color()
    if(count)mesh.setColorAt(0,c)
    scene.add(mesh)
    mesh.count=0
    function add(x:number,y:number,z:number,rx:number,ry=rx,rz=ry,turn=0,wave=0,tilt=0,tint?:number) {
      if(mesh.count>=count) throw RangeError('Cell instance count exceeded')
      const i=mesh.count++
      o.position.set(x,y,z)
      o.scale.set(rx,ry,rz)
      o.rotation.set(turn,wave,tilt,'ZXY')
      o.updateMatrix()
      mesh.setMatrixAt(i,o.matrix)
      const v=.77+.31*scatter(i+191)
      c.set(tint??0xffffff).multiplyScalar(v)
      mesh.setColorAt(i,c)
    }
    function reset() {
      mesh.count=0
      mesh.instanceMatrix.needsUpdate=true
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
    }
    return {mesh,add,reset}
  }
  function render(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,center:Vector3,span:number,
    yaw=0,pitch=0,roll=0,focus?:Focus) {
    const {clientWidth:w,clientHeight:h}=renderer.domElement
    const {pose}=frame
    const height=span/Math.min(1,Math.pow(w/h,.64))
    const distance=height*.5/Math.tan(camera.fov*Math.PI/360)
    camera.position.setFromSphericalCoords(distance,Math.PI/2-pitch-pose.pitch,yaw+pose.yaw).add(center)
    camera.lookAt(center)
    if(roll)camera.rotateZ(roll)
    camera.zoom=pose.zoom
    camera.near=Math.max(.02,distance*.003)
    camera.far=Math.max(350,distance*4)
    camera.setViewOffset(w,h,(pose.panX??0)*h*pose.zoom,(pose.panY??0)*h*pose.zoom,w,h)
    camera.updateProjectionMatrix()
    const sight=focus?.(camera,distance)
    if(sight)return mounted(renderer,out,sight.camera,sight.distance-.38*sight.height,sight.height)
    near.value=distance-.23*height
    range.value=height*.82
    if(lens)return lens.draw(renderer,out,scene,camera,height/camera.zoom,distance,aperture)
    renderer.setRenderTarget(out)
    try{renderer.render(scene,camera)}finally{renderer.setRenderTarget(null)}
  }
  const orthographic=new OrthographicCamera()
  function parallel(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,base:Framing,far=120,section=0) {
    const {clientWidth:w,clientHeight:h}=renderer.domElement
    const {pose}=frame
    const target={...base,yaw:base.yaw+pose.yaw,pitch:base.pitch+pose.pitch,span:base.span/pose.zoom}
    frameCamera(orthographic,target,w/h,far)
    if(section)orthographic.near+=section*Math.max(0,.75*far-1.26*target.span-orthographic.near)
    const x=(pose.panX??0)*base.span,y=-(pose.panY??0)*base.span
    orthographic.left+=x
    orthographic.right+=x
    orthographic.top+=y
    orthographic.bottom+=y
    orthographic.updateProjectionMatrix()
    near.value=.75*far-.38*base.span
    range.value=base.span
    if(lens)return lens.draw(renderer,out,scene,orthographic,target.span,.75*far,aperture)
    renderer.setRenderTarget(out)
    try{renderer.render(scene,orthographic)}finally{renderer.setRenderTarget(null)}
  }
  function mounted(renderer:WebGLRenderer,out:WebGLRenderTarget|null,local:OrthographicCamera|PerspectiveCamera,front:number,depth:number) {
    near.value=front
    range.value=depth
    if(lens)return lens.draw(renderer,out,scene,local,depth,front+.38*depth,aperture)
    renderer.setRenderTarget(out)
    try{renderer.render(scene,local)}finally{renderer.setRenderTarget(null)}
  }
  function dispose(){
    lens?.dispose()
    scene.traverse(m=>{if(m instanceof InstancedMesh)m.dispose()})
    for(const m of materials)m.dispose()
    for(const g of geometries)g.dispose()
    scene.clear()
  }
  return {scene,camera,parallel,mounted,membrane,group,render,line,put,dispose,near,range}
}
export type Slide=ReturnType<typeof slide>
