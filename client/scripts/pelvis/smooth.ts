import { Box3, Vector3 } from 'three'
import type { ReferenceMesh } from '../reference.ts'

export function subdivide(item:ReferenceMesh,passes=1){
  const pos=item.positions
  const indices=Array.from(item.indices)
  const ids=new Map<string,number>()
  const points:Vector3[]=[]
  const vertices=indices.map(i=>{
    const p=new Vector3().fromArray(pos,3*i)
    const key=p.toArray().join(',')
    if(!ids.has(key))ids.set(key,points.push(p)-1)
    return ids.get(key)!
  })
  const before=new Box3().setFromPoints(points)
  let faces=vertices
  for(let pass=0;pass<passes;pass++){
    const n=points.length
    const around=points.map(()=>new Set<number>())
    const mid=new Map<number,number>()
    const opposite=new Map<number,number[]>()
    const next:number[]=[]
    function split(a:number,b:number,c:number){
      around[a].add(b)
      around[b].add(a)
      const key=Math.min(a,b)*n+Math.max(a,b)
      if(!mid.has(key)){
        mid.set(key,points.push(points[a].clone().lerp(points[b],.5))-1)
        opposite.set(key,[])
      }
      opposite.get(key)!.push(c)
      return mid.get(key)!
    }
    for(let i=0;i<faces.length;i+=3){
      const a=faces[i],b=faces[i+1],c=faces[i+2]
      if(a===b||b===c||c===a)continue
      const u=split(a,b,c),v=split(b,c,a),w=split(c,a,b)
      next.push(a,u,w,b,v,u,c,w,v,u,v,w)
    }
    for(const [key,adjacent]of opposite)if(adjacent.length===2){
      const center=points[mid.get(key)!]
      center.lerp(points[adjacent[0]].clone().lerp(points[adjacent[1]],.5),.25)
    }
    const reposition=around.map((row,i)=>{
      const beta=row.size===3?3/16:3/(8*row.size)
      const p=points[i].clone().multiplyScalar(1-beta*row.size)
      for(const j of row)p.addScaledVector(points[j],beta)
      return p
    })
    reposition.forEach((p,i)=>points[i]=p)
    faces=next
  }
  const after=new Box3().setFromPoints(points)
  const factor=before.getSize(new Vector3()).divide(after.getSize(new Vector3()))
  for(const p of points)p.sub(after.min).multiply(factor).add(before.min)
  return {name:item.name,positions:Float32Array.from(points.flatMap(p=>p.toArray())),indices:Uint32Array.from(faces)}
}
