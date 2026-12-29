import { Box3, Mesh, Vector3, Triangle } from 'three'
import type { Body } from '#player'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { fascicles } from '../../src/viewer/neural/paths.ts'
import { registerChest, sourceChest } from '../alignment/airways.ts'
import { referenceAtlas } from '../alignment/pack.ts'
import { surface, triangles } from '../alignment/surface.ts'
import { swallowingEnvelope } from '../neural/space.ts'
import { organs } from '../abdomen/archive.ts'
import { facets,unpack } from '../pleura/lumen.ts'
import { pleura } from '../pleura/archive.ts'
import { seedTract } from '../tract.ts'

export async function space(body:Body) {
  const id='anatomy-'+body,scaffold=seedTract()
  const high=await prepare(referenceAtlas(id),id,scaffold)
  const chest=await registerChest(sourceChest(body),high)
  const walls:{key:string,bounds:Box3,hull:ReturnType<typeof surface>,skin:boolean}[]=[]
  function add(key:string,faces:Triangle[]){
    const bounds=new Box3()
    for(const t of faces)bounds.expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c)
    walls.push({key,bounds,hull:surface(faces),skin:false})
  }
  const tube=swallowingEnvelope(high.digestive!)
  add('swallow',triangles(high.parts.get('esophagus')!,tube.map(p=>p.multiplyScalar(1000))))
  for(const key of ['diaphragm','stomach','small_intestine','colon','ureter_l','ureter_r'])add(key,triangles(high.parts.get(key)!))
  const lungs=pleura(id)
  const {position,index}=lungs.frame.costal_cartilage
  add('costal_cartilage',facets({positions:Float32Array.from(position,x=>x*1e-7),indices:Uint32Array.from(index)},1000))
  for(const {key,geometry}of chest.surfaces)if(key==='cartilage')add(key,triangles(new Mesh(geometry)))
  for(const [key,bytes]of Object.entries(lungs.airway.walls))add(key,facets(unpack(Buffer.from(bytes,'base64')),1000))
  const nerves=new Mesh(fascicles(body))
  add('nerve',triangles(nerves))
  for(const [key,{position,index}]of Object.entries({...lungs.meshes,...organs(body)})){
    const points=Array.from({length:position.length/3},(_,i)=>new Vector3().fromArray(position,i*3).multiplyScalar(.0001))
    const faces=Array.from({length:index.length/3},(_,i)=>new Triangle(points[index[i*3]],points[index[i*3+1]],points[index[i*3+2]]))
    add(key,faces)
  }
  nerves.geometry.dispose()
  chest.release()
  high.dispose()
  return walls
}
