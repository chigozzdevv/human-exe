import { Vector3 } from 'three'
import type { Body } from '#player'
import source from '../../../data/parameters/circulation.json' with {type:'json'}
import { extend, type Change } from '../../src/simulation/branches.ts'

const bedPoints={
 female:[[7,887,-47.1],[5.6,889,-47.5],[4.35,891.9,-46.3],[4.4,894,-43.1],[5.5,895.3,-41],[7.4,894.2,-42],[7.7,891.5,-44.2],[7.5,889,-45.5]],
 male:[[7.5,854,-45.2],[6.1,854.4,-46],[4.7,856.3,-46.6],[4.3,858.3,-46.2],[5.6,859.6,-45],[7,859.3,-44.5],[8.7,857.7,-44.8],[9.1,856.5,-45]]
}

const sites={
  'anatomy-female':[[40,351],[30,367]],
  'anatomy-male':[[34,378],[32,398]],
  female:[[14,322],[18,323]],
  male:[[21,385],[22,379]],
}

export function pelvis(body:Body,k:number,film:boolean){
  const side=k?'l':'r',sign=k?1:-1
  const key=film?body:`anatomy-${body}` as const
  const [artery,vein]=sites[key][k]
  function location(x:number,y:number,z:number){
    if(!film)return new Vector3(sign*x,y,z)
    const height=body==='female'?53+(y-810)*.772:-29+(y-812)*1.005
    return new Vector3(sign*x*1.19,height,z+(body==='female'?32:20))
  }
  const bed=bedPoints[body].map(([x,y,z])=>body==='female'?location(x,y,z):
    location((x-6.5)*.94+6.5-(k?.5:1.25),(y-856)*.94+855,z-2))
  return {artery,vein,bed,location,side}
}

export const changes:Change[]=[]
function split(s:string,label:string,index:number,flow:number){
  const {edges}=source
  const start=edges.findIndex(e=>e.to===s+'Foot')
  const end=edges.findIndex(e=>e.from===s+'Ankle')
  const inlet=s+'Iliac',outlet=s+'Cava',bed=s+'Pelvic',returning=s+'Plexus'
  const total=edges[start].flow
  for(let i=start;i<=end;i++)changes.push({index:i,...edges[i],flow:total-flow,
    from:i===start?inlet:edges[i].from,to:i===end?outlet:edges[i].to})
  const names=['common iliac artery','internal iliac supply','pelvic bed','pelvic plexus return','common iliac vein']
  const stations=['iliac',inlet,bed,returning,outlet,'iliacReturn']
  for(const [j,name]of names.entries())changes.push({
    index:index+j,name:label+' '+name,from:stations[j],to:stations[j+1],flow:j===0||j===4?total:flow,
    pool:j<2?'artery':j===2?'bed':'vein',
  })
}
split('r','Right',source.edges.length,22)
split('l','Left',source.edges.length+5,22)
export const network=extend(source.edges,changes)
