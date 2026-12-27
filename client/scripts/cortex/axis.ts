import { Vector3, type Matrix4 } from 'three'
import { queue } from '../../src/viewer/queue.ts'
import type { Mask } from './mask.ts'

type Step={total:number,i:number}
export function axes(mask:Mask,rings:Vector3[]){
  const {cells,hops,point,occupied,index}=mask
  const cost=new Float64Array(cells.length).fill(Infinity)
  const parent=new Int32Array(cells.length).fill(-1)
  const length=new Float32Array(cells.length)
  const side=new Uint8Array(cells.length)
  const lookup=new Map<number,number>()
  const center=rings[40],axis=rings[80].clone().sub(rings[0]).normalize()
  const queueing=queue<Step>()
  for(let i=0;i<cells.length;i++){
    const d=point(cells[i]).sub(center)
    if(d.lengthSq()<20**2&&Math.abs(d.dot(axis))<15)continue
    lookup.set(cells[i],i)
  }
  const roots=[rings[0],rings[80]].map((p,k)=>{
    const i=lookup.get(index(p))
    if(i===undefined)throw Error('Unregistered cortical exchange terminal')
    cost[i]=0
    side[i]=k+1
    queueing.push({total:0,i})
    return i
  })
  // A distance penalty keeps the path near the centre of the occupied mask.
  while(queueing.heap.length){
    const {i,total}=queueing.pop()
    if(total!==cost[i])continue
    const v=cells[i]
    for(const {at,cost:step} of hops) {
      const d=occupied[v+at]
      if(!d)continue
      const j=lookup.get(v+at)
      if(j===undefined)continue
      const next=total+step/(3+d)**2
      if(next>=cost[j])continue
      parent[j]=i
      length[j]=length[i]+step*.1
      cost[j]=next
      side[j]=side[i]
      queueing.push({total:next,i:j})
    }
  }
  const selected=new Set(roots)
  function trace(x:number,y:number,z:number){
    const target=lookup.get(index(new Vector3(x,y,z)))
    if(target===undefined||!side[target])throw Error('Missing cortical landmark')
    const path=[target]
    while(!selected.has(path.at(-1)!))path.push(parent[path.at(-1)!])
    if(path.length<10)throw Error('Mask branch too short')
    for(const i of path)selected.add(i)
    return path
  }
  const crossings=new Set(roots)
  function sample(projection:Matrix4,path:number[]){
    // Keep branch points fixed while averaging the stair steps of the voxel mask.
    const result=[]
    const distance=(i:number,j:number)=>Math.abs(length[path[i]]-length[path[j]])
    let j=0
    while(j<path.length){
      let r=0,w=0
      const v=new Vector3()
      const terminal=crossings.has(path[j])
      for(let k=Math.max(0,j-22);k<=Math.min(path.length-1,j+22);k++){
        const weight=Math.exp(-.5*(distance(j,k)/3.2)**2)
        if(!terminal)v.addScaledVector(point(cells[path[k]]),weight)
        r+=.1*occupied[cells[path[k]]]*weight
        w+=weight
      }
      if(terminal)v.copy(point(cells[path[j]]))
      else v.divideScalar(w)
      const radius=Math.max(1.14,Math.min(4.8,r/w-.18))
      result.push({id:path[j],v:v.applyMatrix4(projection),r:radius})
      if(j===path.length-1)break
      let end=j+1
      while(end<path.length-1&&!crossings.has(path[end])&&distance(j,end)<9)end++
      const steps=Math.max(1,Math.round(distance(j,end)/4.6))
      const stride=distance(j,end)/steps
      let next=j+1
      while(next<end&&distance(j,next)<stride-.25)next++
      j=steps===1?end:next
    }
    return result
  }
  return {roots,trace,crossings,sample}
}
