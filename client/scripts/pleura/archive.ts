import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { location } from './lumen.ts'
import type { regions } from './larynx.ts'
import catalog from '../../../studio/assets/interiors/manifest.json' with {type:'json'}
import sources from '../../../studio/assets/atlas/manifest.json' with {type:'json'}
import type { Body } from '#player'

type Tissue={position:number[],index:number[],branches:string}
export const costalSource='3ab5ed8b5c4386c6581b027d0994c930764aba88ab80a60bf1296cdba049f129'
export type Surface={position:number[],index:number[]}
export type Fit={source:string,frame:{costal_cartilage:Surface,larynx:Surface},bounds:Record<string,number[]>,meshes:Record<string,Tissue>,airway:ReturnType<typeof regions>}
export const folder='../studio/assets/alignment/pleura'

export function selectedBodies(selection?:string){
  const bodies=(['female','male'] as const).filter(body=>!selection||selection===body)
  if(!bodies.length)throw Error('Unknown anatomical reference '+selection)
  return bodies
}

export function signature(body:Body) {
  const hash=createHash('sha256').update('lobes-v5').update(costalSource)
  hash.update(readFileSync(location(body)))
  hash.update(catalog[`chest-${body}`]).update(catalog.tract)
  const directory='../studio/assets/alignment/'
  const input='../data/parameters/'
  for(const id of [`anatomy-${body}`,`overview-${body}`] as const){
    hash.update(sources[id])
    hash.update(readFileSync(directory+id+'.json.gz'))
    hash.update(readFileSync(directory+'spine/'+id+'.json.gz'))
    hash.update(readFileSync(input+'vessels/'+id+'.json'))
  }
  hash.update(readFileSync(directory+'thorax/'+body+'.json.gz'))
  hash.update(readFileSync(directory+'abdomen/reference-'+body+'.bin.gz'))
  hash.update(readFileSync(directory+'abdomen/wall-'+body+'.json.gz'))
  for(const key of ['nerves','tract','circulation','lung','acini'])hash.update(readFileSync(input+key+'.json'))
  return hash.digest('hex')
}

export function pleura(id:string){
  const body=id.endsWith('female')?'female':'male'
  const data=JSON.parse(gunzipSync(readFileSync(folder+'/'+body+'.json.gz')).toString()) as Fit
  if(data.source!==signature(body))throw Error('Stale pleural registration for '+body)
  return data
}
