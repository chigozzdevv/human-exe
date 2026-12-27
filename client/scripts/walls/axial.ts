import { Box3, Vector3, type Mesh } from 'three'
import type { Body } from '#player'
import type { anatomy } from '../alignment/space.ts'
import { backbone } from '../../src/viewer/flow/routes.ts'
import type { Station } from '../../src/viewer/flow/walls.ts'
import type { sources } from './source.ts'
import { inlets,portStation,valves } from '../../src/viewer/heart/ports.ts'
import { cardiacOrigin } from '../../src/viewer/heart/motion.ts'
import { type Axis } from './shell.ts'

type Atlas=ReturnType<typeof sources>
type Frame=ReturnType<typeof anatomy>

export function axial(body:Body,model:Atlas,parts:Map<string,Mesh>,frame:Frame) {
  const columns=backbone('anatomy-'+body,parts)
  const female=body==='female'
  const used=new Set<string>()
  const routes:{key:string,id:string,axis:(Axis&{min:number})[],vein:boolean}[]=[]
  const find=(from:string,to:string)=>{
    const b=columns.find(c=>c.from===from&&c.to===to)
    if(!b)throw Error('Missing vessel '+from+' to '+to)
    return b.stations
  }
  function assemble(key:string,keys:(number|string)[],line:Station[]){
    if(line.length<3)throw Error('Incomplete axial surface '+key)
    let volume=0,length=0
    const labels=keys.map(x=>'FJ'+x)
    for(const id of labels) {
      const points=model.points.get(id),v=model.volumes.get(id)
      if(!points||!v)throw Error('Missing source '+id)
      volume+=v
      length+=new Box3().setFromPoints(points).getSize(new Vector3()).length()
      used.add(id)
    }
    const nominal=Math.sqrt(volume/(Math.PI*length))
    const axis=line.map(s=>({p:s.p.clone().multiplyScalar(1000),r:nominal,min:s.radius*1000+.4}))
    const p=new Vector3(),n=new Vector3()
    for(const a of axis) {
      for(const wall of frame.still){
        if(wall.skin||wall.bounds.distanceToPoint(a.p)>a.r+.45)continue
        a.r=Math.min(a.r,wall.hull.nearest(a.p,p,n,a.r+.45)-.45)
      }
      a.r=Math.max(a.min,a.r)
    }
    const origin=new Vector3()
    for(let i=1;i<axis.length;i++) {
      const a=axis[i-1],b=axis[i]
      const count=Math.ceil(a.p.distanceTo(b.p)/.22)
      for(let k=0;k<=count;k++){
        const t=k/count
        origin.lerpVectors(a.p,b.p,t)
        const radius=a.r+(b.r-a.r)*t
        let limit=radius+.24
        for(const wall of frame.still){
          if(wall.skin||wall.bounds.distanceToPoint(origin)>limit)continue
          limit=wall.hull.nearest(origin,p,n,limit)
        }
        const excess=radius+.24-limit
        if(excess<=0)continue
        a.r=Math.max(a.min-.285,a.r-excess)
        b.r=Math.max(b.min-.285,b.r-excess)
      }
    }
    routes.push({key,id:labels.join('+'),axis,vein:key.startsWith('ve')})
  }
  function limit(){
    for(let i=0;i<routes.length;i++)for(const second of routes.slice(i+1)){
      const first=routes[i]
      const junctions=[first.axis[0],first.axis.at(-1)!].filter(q=>
        q.p.equals(second.axis[0].p)||q.p.equals(second.axis.at(-1)!.p))
      for(const a of first.axis)for(const b of second.axis){
        const d=a.p.distanceTo(b.p)
        if(d>a.r+b.r+.28||junctions.some(s=>s.p.distanceToSquared(a.p)<42&&s.p.distanceToSquared(b.p)<42))continue
        const available=Math.max(0,d-.28-a.min-b.min)
        const scale=Math.min(1,available/Math.max(.001,a.r+b.r-a.min-b.min))
        a.r=Math.min(a.r,a.min+scale*(a.r-a.min))
        b.r=Math.min(b.r,b.min+scale*(b.r-b.min))
      }
    }
    for(const first of routes)for(const second of routes)if(first.vein&&!second.vein) {
      for(let i=1;i<first.axis.length;i++)for(let j=1;j<second.axis.length;j++) {
        const a=first.axis[i-1],b=first.axis[i],c=second.axis[j-1],d=second.axis[j]
        if(a.p.distanceToSquared(c.p)>625)continue
        const shift=d.p.clone().sub(c.p),p=new Vector3(),q=new Vector3()
        let gap=Infinity
        for(let k=0;k<=10;k++){
          const t=k/10
          p.lerpVectors(a.p,b.p,t)
          const u=Math.min(1,Math.max(0,q.subVectors(p,c.p).dot(shift)/shift.lengthSq()))
          const distance=q.lerpVectors(c.p,d.p,u).distanceTo(p)
          gap=Math.min(gap,distance-a.min*(1-t)-b.min*t-c.min*(1-u)-d.min*u+.8)
        }
        for(const s of [a,b,c,d]){
          const skin=s.min-.4+Math.max(.035,.335*gap)
          s.r=Math.min(s.r,skin)
        }
      }
    }
    for(const {axis}of routes)for(const direction of [1,-1]){
      for(let j=1;j<axis.length;j++){
        const i=direction===1?j:axis.length-1-j
        const a=axis[i],b=axis[i-direction]
        a.r=Math.min(a.r,Math.max(a.min,b.r+.17*a.p.distanceTo(b.p)))
      }
    }
  }
  const origin=cardiacOrigin({body,branches:columns})
  const at=(branch:number,after:boolean)=>{
    const column=columns[branch],k=portStation(column,origin)
    return after?column.stations.slice(k):column.stations.slice(0,k+1)
  }
  const rest=(from:string,to:string)=>find(from,to).slice(1)
  const [valve]=valves.filter(v=>v.branch===9)
  const [upper,lower]=inlets
  const thorax='arteries_thorax',venous='veins_thorax'
  const aorta=at(valve.branch,true).concat(
    rest('root','arch'),rest('arch','archL'),rest('archL','distal'),rest('distal','abdomen'),
    rest('abdomen','renal'),rest('renal','iliac'))
  assemble('aorta',[3413,3411,3427],aorta)
  used.add('FJ1931')
  used.add('FJ1932')
  assemble('vena_cava_superior',[3645],at(upper.branch,false))
  assemble('vena_cava_inferior',[3659,3441],find('iliacReturn','renalReturn')
    .concat(rest('renalReturn','ivc'),at(lower.branch,false).slice(1)))
  assemble(thorax,[3417],find('arch','brachio'))
  for(const side of ['l','r'] as const) {
    const left=side==='l'
    assemble('carotid_'+side,left?[3483,'1682M']:[3564,1682],find(left?'archL':'brachio',side+'Carotid'))
    const distal=(s:Station)=>s.p.y>(female?1.173:1.305)
    const supply=find(left?'distal':'brachio',side+'Sub')
    const arm=find(side+'Sub',side+'Hand').slice(1).filter(distal)
    assemble(thorax,left?[3479,2216]:[3579,2268],supply.concat(arm))
    const neck=find(side+'Drain',side+'Confluence').filter(s=>s.p.y<(female?1.467:1.560))
    const drain=find(side+'Confluence','svc')
    assemble(venous,[left?3485:3585],neck)
    assemble(venous,[left?3482:3583],drain)
    assemble(venous,left?[2217,3486]:[2269,3587],find(side+'Palm',side+'Confluence').filter(distal))
  }
  limit()
  return {used,routes}
}
