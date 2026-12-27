import { Box3,Triangle,Vector3 } from 'three'
import settings from '../../../data/parameters/gastric.json' with {type:'json'}
import { unpack } from '../../src/viewer/gut/format.ts'
import type { Body } from '#player'
import { surface } from '../alignment/surface.ts'
import { fittedTract } from '../tract.ts'
import type { Patch } from './regions.ts'

const directions=new Map(Object.values(settings.regions).flatMap(({axis,vessels})=>
  vessels.map(v=>['FJ'+v,new Vector3().fromArray(axis).normalize()] as const)))

export function envelope(body:Body){
  const tract=unpack(Uint8Array.from(fittedTract()).buffer)
  const {ids,origin,delta,steps}=tract.poses![body]
  const map=new Map(Array.from(ids,(i,j)=>[i,j]))
  const rings=Array.from(tract.groups[5],i=>map.get(i)!)
  const sweep:Triangle[]=[]
  const bounds=new Box3()
  const axis=new Vector3()
  for(let k=0;k<steps;k++){
    const points=Array.from(ids,(_,j)=>{
      const p=new Vector3().fromArray(origin,3*j).multiplyScalar(1000)
      if(k)p.addScaledVector(axis.fromArray(delta,3*((k-1)*ids.length+j)),.01)
      return p
    })
    for(let j=0;j<rings.length;j+=3){
      const triangle=new Triangle(points[rings[j]],points[rings[j+1]],points[rings[j+2]])
      bounds.expandByPoint(triangle.a).expandByPoint(triangle.b).expandByPoint(triangle.c)
      sweep.push(triangle)
    }
  }
  return {wall:surface(sweep),bounds:bounds.expandByScalar(4)}
}

type Barrier=ReturnType<typeof surface>

function fit(points:Vector3[],axis:Vector3,low:number[],high:number[],width:number) {
  const n=points.length
  const height=new Float64Array(n),weight=new Float64Array(n)
  const kernels=new Map<number,Float64Array>()
  const q=new Vector3()
  // Smooth changes along each vessel keep the two sides of a narrow wall moving together.
  function column(i:number){
    const known=kernels.get(i)
    if(known)return known
    const terms=Float64Array.from(points,p=>{
      const z=q.subVectors(points[i],p).dot(axis)
      return Math.exp(-.5*((q.lengthSq()-z*z)/width**2+z*z/180**2))
    })
    kernels.set(i,terms)
    return terms
  }
  for(let turn=0;turn<256;turn++){
    let error=0
    for(let i=0;i<n;i++){
      const y=height[i]-weight[i]
      const next=Math.max(low[i],Math.min(high[i],y))-y
      const change=next-weight[i]
      if(Math.abs(change)<.0005)continue
      const col=column(i)
      for(let j=0;j<n;j++)height[j]+=change*col[j]
      weight[i]=next
      error=Math.max(error,Math.abs(change))
    }
    if(error<.01)break
  }
  for(const [i,p] of points.entries())p.addScaledVector(axis,height[i])
}

export function gastric(body:Body,barriers:Barrier[]){
  const {wall,bounds}=envelope(body)
  const reach=bounds.getSize(new Vector3()).length()
  const q=new Vector3()
  function align(id:string,{points}:Patch) {
    const axis=directions.get(id)
    if(!axis)return
    const reverse=axis.clone().negate()
    const low=points.map(p=>{
      if(!bounds.containsPoint(p))return 0
      const d=wall.distance(q.copy(p).addScaledVector(axis,reach),reverse,reach)
      return d===reach?0:reach-d+settings.clearanceMm
    })
    const max=Math.max(...low)
    if(!max)return
    const high=points.map(p=>{
      let t=max+settings.tissueMm+4
      for(const obstacle of barriers)t=obstacle.distance(p,axis,t)
      return Math.max(0,t-settings.tissueMm)
    })
    const width=Math.max(12,Math.min(36,1.8*max))
    fit(points,axis,low,high,width)
  }
  return {align,axis:(id:string)=>directions.get(id)}
}
