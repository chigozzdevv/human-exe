import { Matrix3, Triangle, Vector3 } from 'three'
import { surface } from '../alignment/surface.ts'
import { weld } from './refine.ts'
import type { Patch } from './regions.ts'
import type { Hit, sources } from './source.ts'

export function facets({points,faces}:Patch) {
  const out:Triangle[]=[]
  for(let i=0;i<faces.length;i+=3)out.push(new Triangle(points[faces[i]],points[faces[i+1]],points[faces[i+2]]))
  return out
}

type Anchor={ref:Vector3,shift:Vector3,d:number,w:number}

export function warp(anchors:Anchor[],spread?:number) {
  const offset=new Vector3(),m=new Vector3(),mean=new Vector3()
  const point=new Vector3(),axis=new Vector3()
  const matrix=new Matrix3()
  const near:Anchor[]=[]
  return (p:Vector3)=>{
    near.length=0
    for(const a of anchors){
      a.d=a.ref.distanceToSquared(p)
      if(spread){near.push(a);continue}
      if(a.d<1e-9)return p.clone().add(a.shift)
      if(near.length===14&&a.d>=near[13].d)continue
      let i=near.length
      while(i&&a.d<near[i-1].d){near[i]=near[i-1];i--}
      near[i]=a
      if(near.length>14)near.length=14
    }
    offset.setScalar(0)
    mean.setScalar(0)
    let sum=0
    for(const a of near){
      a.w=spread?Math.exp(-.5*a.d/(spread*spread)):1/(.08+a.d)**1.35
      offset.addScaledVector(a.shift,a.w)
      mean.addScaledVector(a.ref,a.w)
      sum+=a.w
    }
    offset.divideScalar(sum)
    mean.divideScalar(sum)
    let xx=(spread?2:.08)*sum,xy=0,xz=0,yy=xx,yz=0,zz=xx
    for(const a of near){
      const {x,y,z}=m.subVectors(a.ref,mean)
      xx+=a.w*x*x;xy+=a.w*x*y;xz+=a.w*x*z
      yy+=a.w*y*y;yz+=a.w*y*z;zz+=a.w*z*z
    }
    matrix.set(xx,xy,xz,xy,yy,yz,xz,yz,zz).invert()
    axis.subVectors(p,mean).applyMatrix3(matrix)
    point.copy(p).add(offset)
    for(const a of near) {
      const w=a.w*axis.dot(m.subVectors(a.ref,mean))
      point.addScaledVector(m.subVectors(a.shift,offset),w)
    }
    return point.clone()
  }
}

export function recover(model:ReturnType<typeof sources>,id:string,fit:Patch,indices:number[],hits:Hit[],fitted:Vector3[]) {
  const raw=model.points.get(id)
  if(!raw||raw.length<24||raw.length>14000||fit.faces.length<42)return
  const anchors:Anchor[]=[]
  for(const i of new Set(indices)){
    const hit=hits[i]
    if(hit?.id!==id)continue
    const ref=raw[hit.index]
    anchors.push({ref,shift:fitted[i].clone().sub(ref),d:0,w:0})
  }
  if(anchors.length<14||anchors.length<fit.points.length*.48)return
  const neutral=surface(facets(fit)),q=new Vector3(),n=new Vector3()
  const transform=warp(anchors)
  const points:Vector3[]=[]
  for(const v of raw){
    const p=transform(v)
    const d=neutral.nearest(p,q,n,3.7)
    if(d>=3.7)return
    points.push(p)
  }
  const restored=weld(points,model.faces(id))
  if(restored.faces.length<fit.faces.length*.93)return
  const details=surface(facets(restored))
  if(fit.points.some(p=>details.nearest(p,q,n,1.5)>=1.5))return
  return restored
}
