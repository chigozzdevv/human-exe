import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import type { Arbor } from '../../src/viewer/arbor/graft.ts'
import { hash } from './reference.ts'

const base='../studio/assets/alignment/'
export const folder=base+'arbor'

export function signature(id:string) {
  const digest=createHash('sha256').update(hash).update('shared-rims.3')
  const body=id.endsWith('female')?'female':'male'
  for(const level of ['anatomy','overview']){
    digest.update(readFileSync(base+'vessels/'+level+'-'+body+'.json.gz'))
  }
  digest.update(readFileSync(base+'perfusion/'+body+'.json.gz'))
  for(const name of ['circulation','iliac','viscera','lobule'])digest.update(readFileSync('../data/parameters/'+name+'.json'))
  return digest.update(id).digest('hex')
}

export function arbor(id:string) {
  const file=gunzipSync(readFileSync(folder+'/'+id+'.json.gz'))
  const {source,network}=JSON.parse(file.toString()) as {source:string,network:Arbor}
  if(signature(id)!==source)throw Error('Stale peripheral circulation for '+id)
  return network
}
