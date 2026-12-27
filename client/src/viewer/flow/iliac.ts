import { Vector3 } from 'three'
import type { Link } from '../../simulation/branches.ts'
import type { Channel } from './walls.ts'

export type Junction={
  artery:number
  vein:number
  feed:number[][]
  exchange:number[][]
  drain:number[][]
}
export type Insertion=Junction & {input:number,output:number}

export function divide(base:Channel[],network:Link[],junctions:Junction[],film:boolean) {
  const first=junctions.map((item,k)=>{
    const side=k?'l':'r'
    const input=base.findIndex(b=>b.to===side+'Foot'),output=base.findIndex(b=>b.from===side+'Ankle')
    return {...item,input,output}
  })
  return refine(base,network,first,film)
}

export function refine(base:Channel[],network:Link[],junctions:Insertion[],film:boolean) {
  const lines=base.slice()
  function cut(line:Channel,start:number,end?:number) {
    return {...line,stations:line.stations.slice(start,end===undefined?end:end+1),native:line.native.slice(start,end)}
  }
  function link(path:number[][],wall:string) {
    const stations=path.map(([x,y,z,r])=>({p:new Vector3(x,y,z).multiplyScalar(.001),radius:r*.001}))
    return {from:'',to:'',names:[film?'circulation':wall],native:path.slice(1).map(()=>-1),stations}
  }
  for(const {input,output,artery,vein,feed,exchange,drain} of junctions){
    const a=lines[input],v=lines[output]
    const inlet=link(feed,'arteries_pelvis')
    const bed=link(exchange,'arteries_pelvis')
    const outlet=link(drain,'veins_pelvis')
    inlet.stations[0]=a.stations[artery]
    outlet.stations[outlet.stations.length-1]=v.stations[vein]
    lines[input]=cut(a,artery)
    lines[output]=cut(v,0,vein)
    lines.push(cut(a,0,artery),inlet,bed,outlet,cut(v,vein))
  }
  if(lines.length!==network.length)throw Error('Incomplete pelvic network')
  return lines.map((line,i)=>({...line,from:network[i].from,to:network[i].to}))
}
