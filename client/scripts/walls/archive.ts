import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import atlas from '../../../studio/assets/atlas/manifest.json' with {type:'json'}
import type { Body } from '#player'
import { organFile } from '../abdomen/archive.ts'
import type { register } from '../vascular/bind.ts'
import type { WallRegion } from '../../src/viewer/flow/walls.ts'

export type Region=WallRegion
export type Block={
  position:string
  index:string
  count:number
  length:number
  min:number[]
  max:number[]
  regions:Region[]
}
export interface Archive {
  source:string
  anchors:ReturnType<typeof register>[]
  meshes:Record<string,Block>
}
export const folder='../studio/assets/alignment/vessels'

export function signature(body:Body) {
  const hash=createHash('sha256')
  hash.update(atlas['anatomy-male'])
  hash.update(readFileSync(organFile(body)))
  hash.update(readFileSync('../studio/assets/alignment/abdomen/'+body+'.bin.gz'))
  for(const id of [`anatomy-${body}`,`overview-${body}`] as const) {
    hash.update(atlas[id])
    hash.update(readFileSync('../studio/assets/alignment/'+id+'.json.gz'))
    hash.update(readFileSync('../data/parameters/vessels/'+id+'.json'))
  }
  hash.update(readFileSync('../studio/assets/alignment/pleura/'+body+'.json.gz'))
  hash.update(readFileSync('../studio/assets/alignment/thorax/'+body+'.json.gz'))
  if(body==='female')hash.update(readFileSync('../studio/assets/alignment/arms.json.gz'))
  for(const key of ['circulation','tract','iliac','viscera','nerves','lung','urinary','gastric','muscle','lobule'])hash.update(readFileSync('../data/parameters/'+key+'.json'))
  return hash.digest('hex')
}

// These source labels disagree with the side or body region occupied by the registered mesh.
const regional=new Map([
  ['FJ2190','Left thigh vein'],['FJ2091','Left pelvic arterial branches'],['FJ2195','Right pelvic arterial branches'],
  ['FJ2186','Left dorsal foot vein'],['FJ2199','Right dorsal foot vein'],
  ['FJ3493','Right ascending lumbar vein'],['FJ3589','Left ascending lumbar vein'],
])

export function vesselArchive(id:string) {
  const data=JSON.parse(gunzipSync(readFileSync(folder+'/'+id+'.json.gz')).toString()) as Archive
  if(data.source!==signature(id.endsWith('female')?'female':'male'))throw Error('Stale vessel surfaces for '+id)
  for(const group of Object.values(data.meshes))for(const part of group.regions)part.label=regional.get(part.id)??part.label
  return data
}
