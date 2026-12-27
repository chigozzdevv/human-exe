import { refine } from '../subdivide.ts'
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
  for(let pass=0;pass<passes;pass++)faces=refine(points,faces)
  const after=new Box3().setFromPoints(points)
  const factor=before.getSize(new Vector3()).divide(after.getSize(new Vector3()))
  for(const p of points)p.sub(after.min).multiply(factor).add(before.min)
  return {name:item.name,positions:Float32Array.from(points.flatMap(p=>p.toArray())),indices:Uint32Array.from(faces)}
}
