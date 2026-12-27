import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import type { Body } from '#player'
import { ureter } from '../../src/viewer/renal/ureter.ts'
import config from '../../../data/parameters/pelvis.json' with {type:'json'}
import female from '../../../studio/assets/bodies/female.json' with {type:'json'}
import male from '../../../studio/assets/bodies/male.json' with {type:'json'}

export type Part={position:number[],index:number[]}
export interface Pelvis {
  source:string
  credit:string
  changes:string
  meshes:Record<string,Part>
}
export const folder='../studio/assets/alignment/pelvis'
export function signature(body:Body) {
  return createHash('sha256').update(JSON.stringify(config)).update((body==='female'?female:male).source_sha256).digest('hex')
}

export function pelvic(id:string) {
  const data:Pelvis=JSON.parse(gunzipSync(readFileSync(folder+'/'+id+'.json.gz')).toString())
  if(data.source!==signature(id.endsWith('female')?'female':'male'))throw Error('Stale pelvic geometry for '+id)
  if(id.endsWith('-male')){
    const ducts:Pelvis=JSON.parse(gunzipSync(readFileSync(folder+'/ducts.json.gz')).toString())
    Object.assign(data.meshes,ducts.meshes)
  }
  for(const side of ['l','r'] as const){
    const {wall}=ureter(id.endsWith('female')?'female':'male',side,id.startsWith('overview'))
    data.meshes['ureter_'+side]={
      position:Array.from(wall.attributes.position.array,n=>Math.round(n*1e7)),index:Array.from(wall.index!.array),
    }
    wall.dispose()
  }
  return data.meshes
}
