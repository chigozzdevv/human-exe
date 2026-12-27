import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import type { Body } from '#player'
import type { MeshData } from './envelope.ts'
import sources from '../../../studio/assets/atlas/manifest.json' with {type:'json'}

const root='../studio/assets/alignment/'
export const archive=(body:Body)=>root+'abdomen/wall-'+body+'.json.gz'
export type Wall={source:string,meshes:Record<string,MeshData>}

export function signature(body:Body){
  const digest=createHash('sha256')
  for(const id of [`anatomy-${body}`,`overview-${body}`] as const){
    digest.update(sources[id])
    digest.update(readFileSync(root+id+'.json.gz'))
  }
  return digest.update(readFileSync(root+'thorax/'+body+'.json.gz')).digest('hex')
}

export function abdominal(id:string) {
  const body=id.endsWith('female')?'female':'male'
  const wall:Wall=JSON.parse(gunzipSync(readFileSync(archive(body))).toString())
  if(wall.source!==signature(body))throw Error('Stale abdominal muscle fit for '+body)
  return wall.meshes
}

export const organFile=(body:Body)=>root+'abdomen/organs-'+body+'.json.gz'

export type OrganPack={source:string,meshes:Record<string,MeshData & {duct?:number}>,digest:string,parts:Record<string,number[]>}
export function organSource(body:Body){
  const hash=createHash('sha256').update(signature(body)).update(sources['anatomy-male'])
  for(const name of ['vessels/anatomy-'+body,'tract','nerves'])
    hash.update(readFileSync('../data/parameters/'+name+'.json'))
  hash.update(readFileSync(root+'abdomen/wall-'+body+'.json.gz'))
  hash.update(readFileSync(root+'abdomen/reference-'+body+'.bin.gz'))
  hash.update(readFileSync('../studio/assets/interiors/tract.vtk'))
  return hash.digest('hex')
}

export function organs(body:Body){
  const group:OrganPack=JSON.parse(gunzipSync(readFileSync(organFile(body))).toString())
  if(group.source!==organSource(body))throw Error('Stale abdominal organ fit for '+body)
  return group.meshes
}
