import { mkdirSync,writeFileSync,readFileSync } from 'node:fs'
import { gzipSync,gunzipSync } from 'node:zlib'
import { load } from '../vascular/source.ts'
import { referenceTract } from '../tract.ts'
import { fitTract } from '../../src/viewer/gut/fit.ts'
import { guides } from '../vascular/seeds.ts'
import { hiatus } from './hiatus.ts'
import fits from '../../../data/parameters/tract.json' with {type:'json'}
import { vertices } from './surface.ts'
import source from '../../../studio/assets/atlas/manifest.json' with {type:'json'}
import { corridor } from './corridor.ts'
import type { Body } from '#player'
import type { Mesh } from 'three'

const scaffold=referenceTract()
const target='../studio/assets/alignment/thorax'
mkdirSync(target,{recursive:true})
const shared=['heart','brainstem','trachea','bronchi','lung_l','lung_r','diaphragm','liver']

function capture(mesh:Mesh,body:Body) {
  const position=vertices(mesh).flatMap(p=>(mesh.name==='liver'?corridor(p,body,'liver'):p).toArray().map(v=>Math.round(v*10000)))
  return {position,index:Array.from(mesh.geometry.index!.array)}
}

for(const body of ['female','male'] as const){
  const id=`anatomy-${body}` as const
  const model=await load(id)
  const meshes=Object.fromEntries(shared.map(name=>[name,capture(model.get(name)!,body)]))
  const p=guides(body,'explore').find(v=>v.from==='gut')!.curve.getPoint(0).multiplyScalar(.001)
  const tract=fitTract(body,scaffold,{p,radius:.00125})
  const correction=readFileSync('../studio/assets/alignment/'+id+'.json.gz')
  const {shifts}=JSON.parse(gunzipSync(correction).toString())
  meshes.diaphragm=hiatus(body,model,shifts,tract.swallow)
  const data={source:source[id],neck:fits[body].neck,meshes}
  writeFileSync(target+'/'+body+'.json.gz',gzipSync(JSON.stringify(data),{level:9}))
  console.log(body,shared.length,'shared attachment surfaces')
}
