import { Matrix4,OrthographicCamera,PerspectiveCamera,Quaternion,Vector3,type InstancedMesh,type WebGLRenderer } from 'three'
import type { Compound } from '../../simulation/molecular/library.ts'

export type Projection={eye:Matrix4,projection:Matrix4}
type Request={model:Compound,match?:Projection}

const requests=new WeakMap<WebGLRenderer,Request>()

// Only a ligand drawn by the current camera can supply an extraction pose.
export function registerLigand(mesh:InstancedMesh,source:{id:string,sha256:string,count:number},local:Matrix4){
  mesh.onBeforeRender=(renderer,_,camera)=>{
    const request=requests.get(renderer)
    if(!request)return
    const {model}=request
    if(source.id!==model.deposit?.source||source.sha256!==model.sha256||source.count!==model.atoms.length)return
    const eye=camera.matrixWorldInverse.clone().multiply(mesh.matrixWorld).multiply(local)
    request.match={eye,projection:camera.projectionMatrix.clone()}
  }
}

export function captureLigand(renderer:WebGLRenderer,model:Compound,draw:()=>void){
  const request:Request={model}
  requests.set(renderer,request)
  try{draw();return request.match}finally{requests.delete(renderer)}
}

export function releaseCamera(source:Projection,rawFromSpecimen:Matrix4,target:PerspectiveCamera,distance:number,t:number){
  const origin=new Vector3(),turn=new Quaternion(),scale=new Vector3()
  source.eye.clone().multiply(rawFromSpecimen).decompose(origin,turn,scale)
  if(!(scale.x>0)||origin.z>=0)return
  origin.divideScalar(scale.x)
  const p=source.projection.elements
  const parallel=p[15]===1
  const start=2*(parallel?1/scale.x:-origin.z)/p[5]
  const end=2*distance/target.projectionMatrix.elements[5]
  const height=start*(end/start)**t
  const perspective=(parallel?0:start/-origin.z)*(1-t)+t*end/distance
  const aspect=target.aspect
  const x0=parallel?p[12]:-p[8],y0=parallel?p[13]:-p[9]
  const x=x0*(1-t)-target.projectionMatrix.elements[8]*t
  const y=y0*(1-t)-target.projectionMatrix.elements[9]*t
  const depth=height/Math.max(.001,perspective)
  const rotation=turn.invert().slerp(target.quaternion,t)
  const shift=(1-t)*height/start
  const camera=perspective<.001?
    new OrthographicCamera(-aspect*height/2,aspect*height/2,height/2,-height/2):
    new PerspectiveCamera(360/Math.PI*Math.atan(perspective*.5),aspect)
  camera.position.set(-origin.x*shift,-origin.y*shift,depth).applyQuaternion(rotation)
  camera.quaternion.copy(rotation)
  camera.near=Math.max(.02,depth*.003)
  camera.far=Math.max(350,depth*4)
  camera.setViewOffset(aspect,1,-x*.5*aspect,y*.5,aspect,1)
  camera.updateProjectionMatrix()
  return {camera,height,distance:depth}
}
