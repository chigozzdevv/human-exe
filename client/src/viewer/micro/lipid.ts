import { Group, Matrix4, Quaternion, Vector3 } from 'three'
import { leafletField } from '../molecular/boundary.ts'
import { compartment } from '../molecular/compartment.ts'
import type { Slide } from './slide.ts'

const segments=[[8,32],[43,66],[78,100],[121,143],[174,198],[235,258],[267,290]]

export function receptorFrame(backbone:number[][],align:Quaternion) {
  const positions=new Map(backbone.map(([i,...xyz])=>[i,new Vector3(...xyz).applyQuaternion(align)]))
  const outside=new Vector3(),inside=new Vector3()
  for(const [i,[a,b]] of segments.entries()) {
    const first=positions.get(i%2?b:a),last=positions.get(i%2?a:b)
    if(!first||!last)throw Error('Incomplete A₂A helix')
    outside.add(first)
    inside.add(last)
  }
  outside.divideScalar(segments.length)
  inside.divideScalar(segments.length)
  const y=outside.clone().sub(inside).normalize()
  const x=new Vector3(y.y,-y.x,0).normalize()
  const z=new Vector3().crossVectors(x,y)
  const center=outside.clone().lerp(inside,.5)
  return {positions,center,x,y,z,outside,inside}
}

export function leaflet(s:Slide,backbone:number[][],align:Quaternion) {
  const {center,x,y,z,positions}=receptorFrame(backbone,align)
  const patch=new Group()
  patch.position.copy(center)
  patch.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x,y,z))
  s.scene.add(patch)
  const surround=compartment(s,{environment:'membrane'},center,{plane:0,parent:patch})
  const inverse=patch.quaternion.clone().invert()
  const trace=Array.from(positions.values(),p=>p.sub(center).applyQuaternion(inverse))
  const layer=leafletField(s,trace,0,0,patch)
  function update(cut:number,t:number,span:number){
    patch.visible=cut<.96
    surround(t,span)
    layer(span,t)
  }
  const yaw=Math.atan2(z.x,z.z)
  const right=new Vector3(Math.cos(yaw),0,-Math.sin(yaw))
  const roll=Math.atan2(x.dot(new Vector3().crossVectors(z,right)),x.dot(right))
  return {update,center,yaw,pitch:Math.asin(z.y),roll}
}
