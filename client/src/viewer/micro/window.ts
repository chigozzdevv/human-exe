import { Euler,Matrix4,Quaternion,Vector3,type CatmullRomCurve3 } from 'three'
import { approach,ease,type Framing } from '../atlas/journey.ts'
import type { RespiratoryPose } from '../heart/motion.ts'

export function orientation(pose:Framing,world:Matrix4,yaw:number,pitch:number,weight:number):Framing {
  if(!weight)return pose
  const rotation=(y:number,x:number,z=0)=>new Quaternion().setFromEuler(new Euler(-x,y,z,'YXZ'))
  const reference=new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(world))
  const close=rotation(yaw,pitch).premultiply(reference)
  const view=rotation(pose.yaw,pose.pitch,pose.roll).slerp(close,weight)
  const angles=new Euler().setFromQuaternion(view,'YXZ')
  return {...pose,yaw:angles.y,pitch:-angles.x,roll:angles.z}
}

export function tissueFrame(path:CatmullRomCurve3,distance:number,yaw:number) {
  const center=path.getPointAt(distance)
  const x=path.getTangentAt(distance)
  const direction=x.dot(new Vector3(Math.cos(yaw),0,-Math.sin(yaw)))<0?-1:1
  x.multiplyScalar(direction)
  const y=new Vector3(0,1,0)
  if(Math.abs(x.y)>.967)y.set(Math.sin(yaw),0,Math.cos(yaw))
  y.addScaledVector(x,-y.dot(x)).normalize()
  const z=x.clone().cross(y)
  const world=new Matrix4().makeBasis(x,y,z).scale(new Vector3(1e-6,1e-6,1e-6)).setPosition(center)
  const local=world.clone().invert()
  const lining=Array.from({length:33},(_,i)=>path.getPointAt(Math.max(0,Math.min(1,
    distance+(i-16)*8e-6*direction/path.getLength()))).applyMatrix4(local))
  return {world,local,direction,center,distance,lining,blood:[] as Vector3[]}
}
export type TissueFrame=ReturnType<typeof tissueFrame>
export type WallMount={site:TissueFrame,phase:number,weight:number}

export function wallOptics(phase:number,gland:boolean){
  const close=ease(phase,0,.42)*(1-ease(phase,.701,1))
  const center=new Vector3((phase-.5)*10,-(gland?9.5:12.78)*(.31+.57*close),1.1)
  const span=(gland?42:51)*Math.pow(.33,close)
  return {center,span,yaw:-.32+.64*phase,pitch:.082+.155*close}
}

export function lookInside(base:Framing,site:TissueFrame,phase:number,amount:number,aspect:number,pose:RespiratoryPose,gland=false) {
  const lens=wallOptics(phase,gland)
  const p=pose.point(lens.center.applyMatrix4(site.world))
  const span=lens.span*1e-6/Math.min(1,aspect**.45)
  const frame=approach(base,p,span,amount)
  const target=orientation(frame,site.world,lens.yaw,lens.pitch,ease(amount,.21,.93))
  const wall:WallMount={site,phase,weight:ease(amount,.676,.954)}
  return {pose:target,wall}
}
