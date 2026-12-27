import { CatmullRomCurve3,Matrix4,Vector3,type Box3 } from 'three'
import anchors from '../../../../data/parameters/muscle.json' with {type:'json'}
import type { Body } from '#player'
import { sleeve } from '../flow/fork.ts'
import type { Surface } from '../flow/collar.ts'
import { steps } from '../flow/palette.ts'
import { bedWall } from './lumen.ts'
import { outletAt,type Branch } from '../flow/socket.ts'
import { inlet,outlet,vesselRadius } from './bed.ts'

type Opening=ReturnType<typeof outletAt>
type Region='thigh'|'forearm'
type Side='l'|'r'
type Assembly={wall:Surface,labels:number[],branches:Branch[],sections:number[][][]}
export const exchangeStart=.313
export const muscleScale=1e-6
export const resistanceRadius=32
export const resistanceOffset=1370
export const resistanceSpan=672

export function muscleSite(body:Body,bounds:Map<string,Box3>,region:Region,side:Side){
  const arm=region==='forearm'
  const center=(key:string)=>bounds.get(key+'_'+side)!.getCenter(new Vector3())
  const site=new Vector3().fromArray(anchors[body][region][side])
  const knee=center('patella')
  const axis=(arm?center('humerus').sub(center('hand')):site.clone().sub(knee)).normalize()
  const cross=axis.clone().cross(new Vector3(0,0,1)).normalize()
  const front=cross.clone().cross(axis)
  const frame=new Matrix4().makeBasis(cross,axis,front).scale(new Vector3().setScalar(muscleScale)).setPosition(site)
  return {body,side,region,arm,site,knee,axis,frame}
}

export type Tissue=ReturnType<typeof muscleSite>

function course(unit:Tissue,port:Opening,incoming:boolean){
  const {frame,site,axis,arm}=unit
  const {center,radius,n}=port
  const end=(incoming?inlet:outlet).clone().applyMatrix4(frame)
  const sign=incoming?1:-1
  const inner=(d:number)=>end.clone().addScaledVector(axis,d*sign)
  const departure=center.clone().addScaledVector(n,.0012+2.75*radius)
  const guide=departure.clone().lerp(site,.53)
  guide.z+=arm?.001:.012
  const reach=Math.min(.008,.35*guide.distanceTo(site))
  const path=new CatmullRomCurve3([center,departure,guide,guide.clone().lerp(inner(reach),.69),
    inner(.0023),inner(.00174),inner(.0008),end])
  path.arcLengthDivisions=760
  const length=path.getLength()
  const bridge=port.p.distanceTo(center),total=length+bridge
  function sample(t:number,p=new Vector3()){
    const u=incoming?t:1-t
    if(u<=0)return p.copy(port.p)
    if(u>=1)return p.copy(end)
    const d=u*total
    if(d<bridge)return p.lerpVectors(port.p,center,d/bridge)
    if(total-d<.00174)return p.copy(end).addScaledVector(axis,sign*(total-d))
    return path.getPointAt(Math.min(1,(d-bridge)/length),p)
  }
  const track={
    getPointAt:sample,getLength:()=>total,
    getPoints:(n:number)=>Array.from({length:n+1},(_,i)=>sample(i/n)),
  }
  const r=vesselRadius*muscleScale,a=resistanceRadius*muscleScale
  function width(distance:number){
    if(distance<.001)return r+(a-r)*(distance/.001)**1.34
    if(distance<.00174)return a
    return a+(radius-a)*((distance-.00174)/(length-.00174))**.89
  }
  const centerline=inner(resistanceOffset*muscleScale)
  const x=axis.clone().multiplyScalar(-sign)
  const y=new Vector3(1,0,0).transformDirection(frame)
  const z=x.clone().cross(y)
  const world=new Matrix4().makeBasis(x,y,z).scale(new Vector3().setScalar(muscleScale)).setPosition(centerline)
  const segment={world,local:world.clone().invert(),centerline,x,y,z,at:1-resistanceOffset*muscleScale/total}
  return {port,path,length,track,width,end,sign,segment}
}

type Course=ReturnType<typeof course>

function tube(artery:Course,wall:Surface,rim:number[],record:(v:Vector3,t:number)=>number){
  const {path,port,sign,width,length}=artery
  const {points}=wall
  const u=new Vector3(1,0,0),v=new Vector3(),p=new Vector3(),d=new Vector3()
  let previous:number[]=[]
  const n=172,sides=rim.length
  const edges=new Map<number,number[]>()
  const first=points.length
  const distances=Array.from({length:n},(_,i)=>length*(1-i/n)**2.04)
  if(sign>0)for(const x of [-resistanceSpan*.5,resistanceSpan*.5]){
    const at=(resistanceOffset-x)*muscleScale
    const j=distances.findIndex(t=>t<=at)
    if(j<1)throw Error('Missing arteriole window')
    if(Math.abs(distances[j]-at)<.000004)distances[j]=at
    else if(Math.abs(distances[j-1]-at)<.000004)distances[j-1]=at
    else distances.splice(j,0,at)
  }
  let start=0
  for(const [i,distance] of distances.entries()){
    const t=1-distance/length,r=i===0?port.radius:width(distance)
    path.getPointAt(t,p)
    if(i===0){
      d.copy(port.n)
      if(Math.abs(d.x)>.84)u.set(0,1,0)
    }else if(distance<=.00174){
      const section=artery.segment
      p.copy(artery.end).addScaledVector(section.x,-distance)
      d.copy(section.x)
      u.copy(section.y)
    }else path.getTangentAt(t,d)
    u.addScaledVector(d,-u.dot(d)).normalize()
    v.crossVectors(d,u)
    const fraction=.5+sign*(exchangeStart*t-.5)
    const ring=Array.from({length:sides},(_,j)=>{
      const a=j*Math.PI*2/sides
      return record(p.clone().addScaledVector(u,r*Math.cos(a)).addScaledVector(v,r*Math.sin(a)),fraction)
    })
    const x=resistanceOffset-distance/muscleScale
    if(sign>0&&Math.abs(Math.abs(x)-resistanceSpan*.5)<1e-7)edges.set(Math.sign(x),ring)
    if(i===0){
      port.cut(ring)
      start=wall.index.length
    }else sleeve(wall,previous,ring.slice().reverse())
    previous=ring
  }
  sleeve(wall,previous,sign>0?rim.slice().reverse():rim)
  if(sign>0&&edges.size!==2)throw Error('Arteriole opening mismatch')
  return {start,end:wall.index.length,first,limit:points.length,edges}
}

function supply(unit:Tissue,context:Assembly){
  const {branches,sections,wall,labels}=context
  const {arm,site,side,frame}=unit
  const arterial=branches.find(b=>b.to===side+(arm?'Hand':'Foot'))!
  const venous=branches.find(b=>b.from===side+(arm?'Palm':'Ankle'))!
  const bed=branches.find(b=>b.from===arterial.to&&b.to===venous.from)!
  const offset=arm?.026:.077
  const port=(b:Branch,y:number)=>outletAt(b,site.clone().setY(y),wall,labels,sections[b.index])
  const supply=port(arterial,site.y+offset),drain=port(venous,site.y-.62*offset)
  const afferent=course(unit,supply,true),efferent=course(unit,drain,false)
  const slots=new Map<number,number[]>()
  function add(p:Vector3,t:number){
    const i=wall.points.push(p)-1,k=Math.round(t*steps)
    if(!slots.has(k))slots.set(k,[])
    slots.get(k)!.push(i)
    return i
  }
  const mesh=bedWall(true)
  const base=wall.points.length
  const first=wall.index.length
  for(let i=0;i<mesh.points.length;i++)add(mesh.points[i].clone().applyMatrix4(frame),exchangeStart+(1-2*exchangeStart)*mesh.phase[i])
  for(const k of mesh.index)wall.index.push(k+base)
  const limit=wall.points.length
  const end=wall.index.length
  while(labels.length*3<end)labels.push(bed.index)
  const tubes=[afferent,efferent].map((course,i)=>{
    const ends=mesh.rims[i].map(j=>base+j)
    const sleeve=tube(course,wall,ends,add)
    while(labels.length*3<wall.index.length)labels.push(bed.index)
    return sleeve
  })
  const bins=[...slots.keys()].sort((a,b)=>a-b)
  return {...unit,supply,drain,bed,afferent,efferent,inlet:afferent.track,outlet:efferent.track,
    first,base,limit,end,tubes,rows:bins.map(k=>slots.get(k)!),phase:bins.map(k=>k/steps)}
}

export function attachMuscles(body:Body,bounds:Map<string,Box3>,context:Assembly){
  const regions=['thigh','forearm'] as const
  return regions.flatMap(region=>(['l','r'] as const).map(side=>supply(muscleSite(body,bounds,region,side),context)))
}

export type Supply=ReturnType<typeof supply>
