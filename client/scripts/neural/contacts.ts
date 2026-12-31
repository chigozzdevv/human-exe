import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Triangle,Vector3 } from 'three'
import type { Cable } from '../../src/simulation/nerves.ts'
import { ease } from '../../src/viewer/atlas/journey.ts'
import { anteriorBranch } from '../alignment/register.ts'
import { unpack } from '../pleura/lumen.ts'

export function pulmonaryContacts(cables:Cable[]){
  const file=new URL('../../../studio/assets/alignment/pleura/female.json.gz',import.meta.url)
  const {airway}=JSON.parse(gunzipSync(readFileSync(file)).toString())
  const {positions,indices}=unpack(Buffer.from(airway.walls.bronchi,'base64'))
  const face=new Triangle(),point=new Vector3(),hit=new Vector3()
  return cables.map(cable=>{
    if(cable.kind!=='pulmonary')return cable
    const last=cable.path.length-4
    const end=new Vector3().fromArray(cable.path,last)
    const rest=end.clone().multiplyScalar(.001)
    const target=anteriorBranch(rest.clone())
    let best=Infinity
    for(let i=0;i<indices.length;i+=3){
      face.a.fromArray(positions,3*indices[i])
      face.b.fromArray(positions,3*indices[i+1])
      face.c.fromArray(positions,3*indices[i+2])
      if(face.closestPointToPoint(rest,point).distanceToSquared(rest)<5e-7**2)return cable
      face.closestPointToPoint(target,point)
      const d=point.distanceToSquared(target)
      if(d<best){best=d;hit.copy(point)}
    }
    if(!(best<.002**2))throw Error('Missing bronchial contact for nerve '+cable.to)
    const path=cable.path.slice()
    const offset=hit.clone().multiplyScalar(1000).sub(end)
    // Spread the displacement along the terminal branch, leaving its parent junction fixed.
    let length=0
    const span=Math.min(30,end.distanceTo(point.fromArray(path)))
    for(let i=last;i>0&&length<span;i-=4){
      const weight=1-ease(length,0,span)
      point.fromArray(path,i)
      length+=point.distanceTo(hit.fromArray(path,i-4))
      point.addScaledVector(offset,weight).toArray(path,i)
    }
    return {...cable,path}
  })
}
