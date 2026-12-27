import { writeFileSync } from 'node:fs'
import { type Mesh } from 'three'
import type { Body } from '#player'
import { load } from '../vascular/source.ts'
import { surface,triangles } from '../alignment/surface.ts'
import { backbone,column } from '../../src/viewer/flow/routes.ts'
import { divide, type Junction } from '../../src/viewer/flow/iliac.ts'
import { walls } from '../../src/viewer/flow/walls.ts'
import { changes,network } from './config.ts'
import { supply } from './flow.ts'
import { coordinates,region,space } from './space.ts'

const set:Record<string,Junction[]>={},volumes:Record<string,number[]>={}
let failures=0
function check(id:string,parts:Map<string,Mesh>,group:Junction[],excluded?:ReturnType<typeof space>){
  const channels=divide(backbone(id,parts),network,group,!id.includes('-'))
  const lumen=walls(parts,channels)
  const faces=triangles(lumen.fluid)
  const whole=surface(faces.slice())
  const active=faces.filter((_,i)=>lumen.labels[i]>=network.length-10)
  const self=active.filter(t=>whole.intersects(t))
  const other=excluded?active.filter(t=>excluded.intersects(t)):[]
  if(self.length||other.length)failures++
  for(const [key,list]of [['self',self],['organ',other]] as const)if(list.length)
    console.log(id,key,list.length,coordinates(list[0].a),coordinates(list.at(-1)!.a))
  if(id.startsWith('anatomy-'))volumes[id.slice(8)]=channels.map(b=>column(b.stations).volumeMl)
  lumen.dispose()
  console.log(id,active.length,'faces')
}

async function plan(body:Body,film:boolean){
  const id=film?body:'anatomy-'+body
  if(process.argv.length>2&&!process.argv.slice(2).includes(id))return
  if(film){
    const parts=await load(id)
    const base=backbone(id,parts)
    const blood=walls(parts,base)
    const avoid=space(triangles(blood.fluid))
    blood.dispose()
    const group=set[id]=supply(body,base,film,avoid.gap)
    check(id,parts,group)
  }else{
    const {high,low,geometry,dispose}=await region(body,true)
    const omit=[body==='female'?'uterus':'prostate','reproductive']
    const rest=[...geometry].filter(([name])=>!omit.includes(name))
    const spaceForFlow=space(rest.flatMap(([,t])=>t))
    const group=set[id]=supply(body,backbone(id,high.parts),film,spaceForFlow.gap)
    const tissue=space(rest.filter(([key])=>key!=='vessels').flatMap(([,t])=>t))
    check(id,high.parts,group,tissue)
    check(low.id,low.parts,group,tissue)
    dispose()
  }
}
for(const body of ['female','male'] as const)for(const film of [false,true])await plan(body,film)
if(failures)throw Error('Overlapping pelvic surfaces')
if(Object.keys(set).length===4){
  const data={
    sources:['https://www.ncbi.nlm.nih.gov/books/NBK560486/','https://www.ncbi.nlm.nih.gov/books/NBK482267/',
      'https://www.ncbi.nlm.nih.gov/books/NBK540987/','https://pubmed.ncbi.nlm.nih.gov/10546712/'],
    basis:'Each internal iliac route diverts 22 mL/min from the corresponding lower body pool at rest. This shared illustrative split is of the order of a reported follicular uterine flow. It does not estimate total pelvic or prostate perfusion.',
    changes,volumes,set,
  }
  writeFileSync('../data/parameters/iliac.json',JSON.stringify(data)+'\n')
}
