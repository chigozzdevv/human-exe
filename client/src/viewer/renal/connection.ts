import { CatmullRomCurve3,Vector3 } from 'three'
import type { Body } from '#player'
import { cuff,type Surface } from '../flow/collar.ts'
import { steps } from '../flow/palette.ts'
import { outletAt,type Branch } from '../flow/socket.ts'
import { nephron,renalTransit,type TuftRoutes } from './paths.ts'
import { cortex,papillaAt,site,unit,type Site } from './site.ts'

export type Lumen={
  points:number[],index:number[],ports:number[][],phase:number[],
  course:{pattern:TuftRoutes,aff:number[][],eff:number[][]}
}

const clocks=new WeakMap<Lumen,ReturnType<typeof renalTransit>>()
function capillaries(template:Lumen) {
  const prior=clocks.get(template)
  if(prior)return prior
  const curve=(path:number[][])=>new CatmullRomCurve3(path.map(p=>new Vector3().fromArray(p)))
  const {pattern,aff,eff}=template.course
  const current=renalTransit(nephron(pattern,curve(aff),curve(eff)))
  clocks.set(template,current)
  return current
}
type Context={wall:Surface,sections:number[][][],branches:Branch[],labels:number[]}
type Port=ReturnType<typeof outletAt>

function vessel(k:number,bed:Site,port:Port,gate:number[],wall:Surface,add:(v:Vector3,t:number)=>number){
  const key=k?'outlet':'inlet'
  const path=bed[key]
  const {length,delta}=bed.joins[key]
  const count=Math.ceil(length/(k?.000022:.000048))
  const x=new Vector3(0,1,0),y=new Vector3()
  let previous:number[]=[]
  const last=k?.583:.417
  const start=wall.points.length
  for(let i=0;i<=count;i++){
    const t=i/count
    const d=length*(1-t)+6.5*unit*t
    const u=d/path.getLength()
    const center=i?path.getPointAt(k?u:1-u):port.center
    const axis=i?path.getTangentAt(k?u:1-u).multiplyScalar(k?-1:1):port.n
    if(!i&&Math.abs(axis.y)>.96)x.set(1,0,0)
    x.addScaledVector(axis,-axis.dot(x)).normalize()
    y.crossVectors(axis,x)
    const radius=i?innerRadius(bed,key,center)+delta(d):port.radius
    const ring=Array.from({length:10},(_,j)=>{
      const angle=j*Math.PI/5
      const p=center.clone().addScaledVector(x,radius*Math.cos(angle)).addScaledVector(y,radius*Math.sin(angle))
      return add(p,port.t+(last-port.t)*t)
    })
    if(!i){
      port.cut(ring)
      for(const vertex of ring)bed.joins[key].edge.unshift(wall.points[vertex])
    }
    else for(let j=0;j<10;j++){
      const m=(j+1)%10
      wall.index.push(previous[j],previous[m],ring[j],ring[j],previous[m],ring[m])
    }
    previous=ring
  }
  cuff(wall,previous,gate)
  return {start,limit:wall.points.length}
}

export function taper(site:Pick<Site,'wall'>,p:Vector3){
  const d=Math.min(p.distanceTo(site.wall.proximal.center),p.distanceTo(site.wall.ascending.center))
  const t=Math.min(1,Math.max(0,(d-.000176)/.000187))
  return .48+.52*t*t*(3-2*t)
}
export function innerRadius(bed:Site,key:'inlet'|'outlet',p:Vector3){
  return unit*(key==='inlet'?3.11:2.958*taper(bed,p))
}

export function renalBed(body:Body,side:'r'|'l',template:Lumen,context:Context){
  const {wall,sections,labels,branches}=context
  const bed=branches.find(b=>b.from===side+'Kidney')!
  const tuft=cortex(body,side),papilla=papillaAt(body,side)
  const port=(t:number,guide:Vector3)=>outletAt(bed,guide,wall,labels,sections[bed.index],t)
  const supply=port(.26,tuft)
  const drain=port(.72,tuft.clone().lerp(papilla,.56))
  const unit=site(tuft,papilla,[supply,drain])
  const slots=new Map<number,number[]>()
  function vertex(v:Vector3,t:number){
    const id=wall.points.push(v)-1
    const key=Math.round(steps*t)
    if(!slots.has(key))slots.set(key,[])
    slots.get(key)!.push(id)
    return id
  }
  const start=wall.points.length,first=wall.index.length
  for(const [i,t]of template.phase.entries()){
    const p=new Vector3().fromArray(template.points,i*3).multiplyScalar(.0001)
    vertex(p.applyMatrix4(unit.world),.417+.166*t/1024)
  }
  for(const i of template.index)wall.index.push(start+i)
  const limit=wall.points.length
  const leads=[supply,drain].map((port,i)=>{
    const gate=template.ports[i].map(v=>v+start)
    return vessel(i,unit,port,gate,wall,vertex)
  })
  while(labels.length*3<wall.index.length)labels.push(bed.index)
  const clock=capillaries(template)
  function transit(t:number,id:number,p:Vector3){
    if(t<supply.t||t>drain.t)return
    if(t<.417||t>.583){
      const key=t<.417?'inlet':'outlet'
      const u=t<.417?(.417-t)/(.417-supply.t):(t-.583)/(drain.t-.583)
      const d=u*unit[key].getLength()
      unit[key].getPointAt(t<.417?1-u:u,p)
      return innerRadius(unit,key,p)+unit.joins[key].delta(d)
    }
    const d=(t-.417)/.166*clock.length
    clock.place(d,id,p).applyMatrix4(unit.world)
    return .0000035
  }
  const keys=Array.from(slots.keys()).sort((a,b)=>a-b)
  return {bed,side,unit,supply,drain,clock,transit,start,limit,first,leads,end:wall.index.length,
    rows:keys.map(k=>slots.get(k)!),phase:keys.map(k=>k/steps)}
}

export type RenalBed=ReturnType<typeof renalBed>
