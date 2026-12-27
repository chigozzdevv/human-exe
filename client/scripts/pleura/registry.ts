import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import type { Body } from '#player'
import { signature } from './archive.ts'

export const territoryFolder='../studio/assets/alignment/perfusion'

export function bloodSource(body:Body){
  const hash=createHash('sha256').update('joined-airways-v3').update(signature(body))
  hash.update(readFileSync('../studio/assets/alignment/pleura/'+body+'.json.gz'))
  for(const name of ['viscera','iliac','acini'])hash.update(readFileSync('../data/parameters/'+name+'.json'))
  return hash.digest('hex')
}

export function lungSupply(body:Body){
  const bytes=readFileSync(territoryFolder+'/'+body+'.json.gz')
  const {source,lungs}=JSON.parse(gunzipSync(bytes).toString()) as {source:string,lungs:Record<string,string>}
  if(source!==bloodSource(body)||!lungs.lung_l||!lungs.lung_r)throw Error('Outdated pulmonary branches for '+body)
  return lungs
}
