import { readFileSync,writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { aligned } from '../alignment/pack.ts'
import { join } from 'node:path'
import { Box3,Mesh,Vector3 } from 'three'
import type { Body } from '#player'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { decodeChest } from '../../src/viewer/chest/fit.ts'
import { smallerAirways } from '../../src/viewer/chest/branches.ts'
import { airwayPack } from '../alignment/airways.ts'

const word=(n:number)=>Buffer.from(Uint32Array.of(n).buffer)
const point=(v:Vector3)=>Buffer.from(Float32Array.from(v.toArray()).buffer)
const millimeters=(v:Vector3)=>point(v.clone().multiplyScalar(1000))

function group(name:string,meshes:Mesh[],bounds:Box3) {
  const packets:Buffer[]=[]
  let count=0
  for(const m of meshes){
    const pos=m.geometry.attributes.position
    const faces=m.geometry.index?.array
    const n=faces?.length??pos.count
    const coords=new Float32Array(3*n)
    const points=Array.from({length:pos.count},(_,i)=>new Vector3().fromBufferAttribute(pos,i)
      .applyMatrix4(m.matrixWorld).multiplyScalar(1000))
    let size=0
    for(let i=0;i<n;i+=3) {
      const a=points[faces?.[i]??i],b=points[faces?.[i+1]??i+1],c=points[faces?.[i+2]??i+2]
      if(!(bounds.containsPoint(a)||bounds.containsPoint(b)||bounds.containsPoint(c)))continue
      a.toArray(coords,size)
      b.toArray(coords,size+3)
      c.toArray(coords,size+6)
      size+=9
    }
    packets.push(Buffer.from(coords.buffer,0,size*4))
    count+=size/9
  }
  return [word(name.length),Buffer.from(name),word(count),...packets]
}

export async function territories(directory:string,body:Body) {
  const id='anatomy-'+body
  const source=readFileSync('../studio/assets/interiors/chest-'+body+'.glb')
  const atlas=readFileSync('../studio/assets/atlas/'+id+'.glb')
  const high=aligned(atlas,id,createHash('sha256').update(atlas).digest('hex'),{vascular:false,arbor:false})
  const a=await prepare(Uint8Array.from(high).buffer,id)
  const chest=await decodeChest(Uint8Array.from(await airwayPack(source,body,high)).buffer,a)
  const result:string[]=[]
  const blood=a.vessels!.fluid
  const muscle=a.parts.get('heart')!
  const central=chest.surfaces.filter(s=>['carina','trachea','bronchi','cartilage'].includes(s.key))
    .map(s=>new Mesh(s.geometry,muscle.material))
  for(const name of ['bronchi','trachea'])central.push(a.parts.get(name)!)
  const bones=['ribs_l','ribs_r','costal_cartilage','scapula_l','scapula_r','sternum','spine_thoracic','clavicle_l','clavicle_r']
  const obstacles=[...bones,'esophagus','liver','spleen','diaphragm','heart'].map(key=>a.parts.get(key)!)
  try{
    for(const s of chest.sides){
      const small=smallerAirways(s.branches)
      const distal=s.duct.physical
      const fixture=[small,distal].map(g=>new Mesh(g,muscle.material))
      const lung=a.parts.get('lung_'+s.side[0])!
      const bounds=s.lungs.clone()
      bounds.min.multiplyScalar(1000).floor()
      bounds.max.multiplyScalar(1000).ceil()
      bounds.expandByScalar(5)
      const cover=bounds.clone().expandByScalar(6)
      const file=join(directory,body+'-'+s.side+'.flow')
      const {bed}=s
      const ends=s.branches.filter(b=>b.terminal)
      const packets=[point(bounds.min),point(bounds.max),millimeters(bed.stations[0].p),
        millimeters(bed.stations.at(-1)!.p),word(ends.length),...ends.map(b=>millimeters(b.b)),
        ...group('lobes',[lung],cover),...group('blood',[blood],cover),
        ...group('small',fixture,cover),...group('air',central,cover),...group('organs',obstacles,cover)]
      writeFileSync(file,Buffer.concat(packets))
      result.push(file)
      for(const m of fixture)m.geometry.dispose()
    }
    return result
  }finally{
    chest.dispose()
    a.dispose()
  }
}
