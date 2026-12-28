import type { Vector3 } from 'three'
import { contact } from '../../simulation/molecular/contacts.ts'
import type { Protein } from '../../simulation/molecular/library.ts'
import type { BindingSite } from '../../simulation/sites.ts'
import { point } from '../micro/slide.ts'

export function atomFrame(model:Protein|BindingSite,positions:Vector3[],landmarks?:boolean[]){
  const pair=landmarks?undefined:contact(model)
  const ids=pair?[pair.a,pair.b]:positions.flatMap((_,i)=>landmarks?.[i]?[i]:[])
  if(ids.length<2)throw Error('Missing atomic landmark '+model.id)
  const bonded=new Set(ids)
  for(let step=0;step<2;step++){
    const prev=new Set(bonded)
    for(const [i,j] of model.bonds){
      if(prev.has(i))bonded.add(j)
      if(prev.has(j))bonded.add(i)
    }
  }
  const atoms=ids.map(id=>positions[id])
  const center=atoms.reduce((p,a)=>p.add(a),point()).divideScalar(ids.length)
  const span=Math.max(6.9,2.66*(Math.max(...atoms.map(a=>a.distanceTo(center)))+.77))
  const axis=pair?atoms[1].clone().sub(atoms[0]).normalize():undefined
  const local=positions.flatMap((p,i)=>p.distanceToSquared(center)<81&&!ids.includes(i)?[{p,weight:bonded.has(i)?1.65:.24}]:[])
  const offset=point(),eye=point(),look=point()
  let cost=Infinity
  for(let i=0;i<128;i++){
    const z=1-.91*i/127
    const radius=Math.sqrt(1-z*z)
    eye.set(radius*Math.cos(i*2.4),radius*Math.sin(i*2.4),z)
    const along=axis?.dot(eye)??0
    if(Math.abs(along)>.24)continue
    let loss=1.92*(1-z)+23*along**2
    for(const p of atoms){
      for(const neighbor of local){
        offset.copy(neighbor.p).sub(p)
        const depth=offset.dot(eye)
        if(depth<.04)continue
        const d=offset.lengthSq()-depth*depth
        if(d<1.44)loss+=neighbor.weight*(1.44-d)
      }
    }
    if(!axis)for(const a of atoms)for(const b of atoms){
      if(a===b)continue
      offset.copy(b).sub(a)
      const projected=offset.lengthSq()-offset.dot(eye)**2
      if(projected<.96)loss+=.82*(.96-projected)
    }
    if(loss<cost){cost=loss;look.copy(eye)}
  }
  if(!Number.isFinite(cost))throw Error('No clear view of '+model.id)
  const yaw=Math.atan2(look.x,look.z)
  const pitch=Math.asin(look.y)
  return {ids,bonded,center,span,yaw,pitch,look,pair}
}
