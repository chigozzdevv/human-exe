import { Vector3 } from 'three'
import { network } from './paths.ts'
import type { Tract } from '../gut/fit.ts'

export const gastricTerminals={anterior:39410,posterior:39420}

export function gastricMotion(tract:Tract){
  const {shape}=tract
  if(!shape)throw Error('Missing stomach registration')
  const {ids,steps,delta}=shape
  const next=new Vector3()
  const branches=network(tract.body).fibres.filter(edge=>edge.kind==='gastric')
  const bind=(id:number,side:number)=>{
    const at=ids.indexOf(id)
    if(at<0||tract.axis.getW(id)!==24)throw Error('Unregistered gastric branch')
    const nerve=branches.find(edge=>edge.side===side)
    if(!nerve)throw Error('Missing gastric branch')
    const tip=new Vector3().fromArray(nerve.path,nerve.path.length-4).multiplyScalar(.001)
    const shift=new Vector3().fromBufferAttribute(tract.positions,id).sub(tip)
    return (out:Vector3,t:number)=>{
      const u=t*(steps-1),k=Math.min(steps-2,Math.floor(u))
      const i=3*(k*ids.length+at)
      if(k)out.fromArray(delta,i-3*ids.length)
      else out.setScalar(0)
      return out.lerp(next.fromArray(delta,i),u-k).multiplyScalar(.00001).add(shift)
    }
  }
  return {anterior:bind(gastricTerminals.anterior,1),posterior:bind(gastricTerminals.posterior,-1)}
}
