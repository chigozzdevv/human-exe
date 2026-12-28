import { Vector3 } from 'three'
import site from '../../../data/parameters/lobule.json' with {type:'json'}
import type { Body } from '#player'
import type { Link } from '../../src/viewer/arbor/graft.ts'
import { clearance,route } from '../alignment/path.ts'
import type { Segment } from './parts.ts'

function passage(root:Vector3,gate:Vector3,out:Vector3,part:Segment){
  const {wall}=part
  const normal=new Vector3(),p=new Vector3(),n=new Vector3()
  const room=(q:Vector3,d:number)=>wall.inside(q)?wall.nearest(q,p,n,d):0
  const target=new Vector3()
  if(wall.nearest(root,target,normal)>.0001)throw Error('Detached liver branch '+part.record.id)
  const entry=gate.clone().addScaledVector(out,.41)
  const exits=[.41,-.41,.24,-.24,.12,-.12].map(d=>target.clone().addScaledVector(normal,d))
    .filter(q=>room(q,1)>.045&&room(q.clone().lerp(target,.62),1)>.012)
    .sort((a,b)=>room(b,1)-room(a,1))

  for(const end of exits)for(const [rad,spacing]of [[.26,.36],[.19,.25],[.11,.18],[.064,.13]]){
    if(room(entry,1)<rad||room(end,1)<rad)continue
    const result=route([entry,entry.clone().lerp(end,.5),end],room,rad,18000,spacing)
    if(!result)continue
    const {path}=result
    const radius=path.map(q=>room(q,1.52))
    for(let i=1;i<path.length;i++){
      const d=clearance(path[i-1],path[i],room,1.52,.024)
      radius[i-1]=Math.min(radius[i-1],d)
      radius[i]=Math.min(radius[i],d)
    }
    if(radius.some(d=>d<.042))continue
    return path.map((q,i)=>[q.x,q.y,q.z,radius[i]].map(x=>Math.round(x*1e6)*1e-6))
  }
  throw Error('Narrow hepatic passage at '+part.record.id)
}

export function perfusion(body:Body,parts:Segment[],links:Link[]){
  const origin=new Vector3().fromArray(site[body].centreMm)
  for(const id of [site.portal,site.artery,site.vein]){
    const owners=parts.filter(q=>q.record.id===id)
    const link=links.find(q=>q.patch===owners[0]?.i)
    if(owners.length!==1||!link)throw Error('Missing hepatic connection '+id)
    const gate=new Vector3()
    owners[0].wall.nearest(origin,gate,new Vector3())
    const outward=gate.clone().sub(origin).normalize()
    link.lumen=passage(new Vector3().fromArray(link.atPatch),gate,outward,owners[0])
  }
}
