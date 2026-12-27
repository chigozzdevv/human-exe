import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Box3, Mesh, Vector3, type Triangle } from 'three'
import type { Body } from '#player'
import { seedTract } from '../tract.ts'
import { referenceAtlas } from '../alignment/pack.ts'
import { surface,triangles } from '../alignment/surface.ts'
import { backbone } from '../../src/viewer/flow/routes.ts'
import { divide } from '../../src/viewer/flow/iliac.ts'
import iliac from '../../../data/parameters/iliac.json' with {type:'json'}
import { network } from './config.ts'
import { walls, type Channel } from '../../src/viewer/flow/walls.ts'
import { chamberOrigin } from '../../src/viewer/renal/fit.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { fitTract } from '../../src/viewer/gut/fit.ts'
import { unpack } from '../../src/viewer/gut/format.ts'
import { fascicles } from '../../src/viewer/neural/paths.ts'
import { regionalParts, pairedDucts } from '../../src/viewer/pelvis/fit.ts'

export const buffer=(id:string)=>Uint8Array.from(gunzipSync(readFileSync('assets/'+id+'.bin.gz'))).buffer
export const mm=(p:Vector3)=>p.clone().multiplyScalar(1000)
export const coordinates=(p:Vector3)=>p.toArray().map(n=>+n.toFixed(3))

export function space(faces:Triangle[]) {
  const area=surface(faces)
  const center=new Vector3(),normal=new Vector3()
  const gap=(p:Vector3,limit:number)=>area.nearest(p,center,normal,limit)
  return {...area,gap}
}

export function checkBladder(body:Body,mesh:Mesh,faces:Triangle[],labels:number[],branches:Channel[]) {
  const wall=surface(triangles(mesh))
  const c=mm(chamberOrigin(mesh,body))
  const remaining=new Set(['rVesicalSupply','lVesicalSupply','rVesicalVein','lVesicalVein'])
  const attachments=new Set(remaining)
  const dir=new Vector3()
  let clearance=Infinity
  for(const [i,face]of faces.entries()){
    const {from,stations}=branches[labels[i]]
    const contact=wall.intersects(face)
    if(!contact&&!from.endsWith('Vesical'))continue
    if(contact&&!attachments.has(from))throw Error(body+' unexpected bladder crossing by '+from)
    const end=mm((from.endsWith('Vein')?stations[0]:stations.at(-1)!).p)
    if(contact)remaining.delete(from)
    for(const p of [face.a,face.b,face.c]){
      if(contact&&end.distanceTo(p)>1)throw Error(body+' bladder crossing away from the wall junction at '+from)
      const d=dir.subVectors(p,c).length()
      clearance=Math.min(clearance,d-wall.distance(c,dir.normalize()))
    }
  }
  if(remaining.size)throw Error(body+' detached bladder vessels '+[...remaining].join(', '))
  if(!(clearance>.1&&Number.isFinite(clearance)))throw Error(body+' bladder lining clearance '+clearance+' mm')
  return clearance
}

export async function region(body:Body,stage:boolean|'iliac'|'ureters'=false) {
  async function load(level:string){
    const id=level+'-'+body
    return prepare(stage==='ureters'?referenceAtlas(id,true,true):buffer(id),id)
  }
  const [high,low]=await Promise.all([load('anatomy'),load('overview')])
  const vessels=high.vessels!
  const ref=vessels.branches.find(b=>b.from==='gut')!.stations[0]
  const tract=fitTract(body,stage==='ureters'?seedTract():unpack(buffer('tract')),ref)
  const neural=fascicles(body)
  const bounds=new Box3(new Vector3(-115,757,-142),new Vector3(115,1160,130))
  const include=(t:Triangle)=>bounds.containsPoint(t.a)||bounds.containsPoint(t.b)||bounds.containsPoint(t.c)
  const geometry=new Map<string,Triangle[]>()
  const add=(key:string,f:Triangle[])=>geometry.set(key,[...geometry.get(key)??[],...f.filter(include)])
  for(const part of tract.surfaces.slice(1))add('bowel',triangles(new Mesh(part.geometry)))
  add('nerves',triangles(new Mesh(neural)))
  for(const a of [high,low]){
    if(stage&&stage!=='ureters'){
      const base=backbone(a.id,a.parts)
      const blood=walls(a.parts,stage==='iliac'?divide(base,network,iliac.set[`anatomy-${body}`],false):base)
      add('vessels',triangles(blood.fluid))
      blood.dispose()
    }else add('vessels',triangles(a.vessels!.fluid))
    for(const key of [...regionalParts,'reproductive','pelvis','spine_lumbar','iliopsoas_l','iliopsoas_r',
      'liver','pancreas','spleen','abdominal_muscles','pelvic_floor','kidney_l','kidney_r','ureter_l','ureter_r']){
      if(stage===true&&pairedDucts.includes(key))continue
      const part=a.parts.get(key)
      if(part)add(key,triangles(part))
    }
  }
  function dispose(){
    high.dispose()
    low.dispose()
    neural.dispose()
    for(const part of tract.surfaces)part.geometry.dispose()
  }
  return {high,low,vessels,geometry,dispose}
}
