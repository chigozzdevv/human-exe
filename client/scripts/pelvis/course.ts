import { CatmullRomCurve3, Vector3, type Triangle } from 'three'
import { route,type Clearance } from '../alignment/path.ts'
import type { Channel } from '../../src/viewer/flow/walls.ts'
import type { Insertion } from '../../src/viewer/flow/iliac.ts'
import { coordinates,space } from './space.ts'
import { branch,smooth } from './flow.ts'
import type { targets } from './targets.ts'

type Goal=ReturnType<typeof targets>[number]
const xyz=(row:number[])=>new Vector3(...row)
const radius=(row:number[])=>row[3]

function clearance(occupied:number[][],gap:Clearance) {
  const keys=new Map<number,{p:Vector3,r:number}[]>()
  const key=(x:number,y:number,z:number)=>x*1024*1024+y*1024+z
  for(const row of occupied){
    const p=xyz(row),r=radius(row)
    for(let i=Math.floor((p.x-4)/4);i<=Math.floor((p.x+4)/4);i++)
      for(let j=Math.floor((p.y-4)/4);j<=Math.floor((p.y+4)/4);j++)
        for(let k=Math.floor((p.z-4)/4);k<=Math.floor((p.z+4)/4);k++){
          const id=key(i,j,k)
          if(!keys.has(id))keys.set(id,[])
          keys.get(id)!.push({p,r})
        }
  }
  return function available(p:Vector3,limit:number) {
    let d=gap(p,limit)
    const list=keys.get(key(Math.floor(p.x/4),Math.floor(p.y/4),Math.floor(p.z/4)))
    if(list)for(const {p:q,r} of list)if(p.distanceToSquared(q)<(r+d)**2)d=Math.max(0,p.distanceTo(q)-r)
    return d
  }
}

function routeTo(goal:Goal,vein:boolean,wall:Channel,room:Clearance) {
  const {name,side,guide,bed,thin}=goal
  const target=vein?bed.at(-1)!:bed[0]
  const via=guide(vein)
  const {center,out,radius}=branch(wall,vein?goal.vein:goal.artery,via[0],room)
  const radiusMin=thin?.066:.121
  const entry=(p:Vector3,limit:number)=>{
    const d=room(p,limit)
    if(d>=limit)return limit
    return d+Math.max(0,.62-p.distanceTo(target)*.18)
  }
  const focus=new CatmullRomCurve3([out,...via,target]).getSpacedPoints(68)
  const clearance=goal.bladder?.74:.81
  const leg=route(focus,entry,clearance,65000)
  if(!leg)throw Error('No route '+side+' '+name+' '+(vein?'return':'supply')+' '+coordinates(out)+' → '+coordinates(target)+' '+entry(target,3))
  const points=smooth(leg.sample(Math.ceil(leg.length/1.07)),entry,clearance+.075)
  const line=new CatmullRomCurve3(points)
  const length=line.getLength()
  const result=line.getSpacedPoints(Math.ceil(length/.93)).map((p,i,list)=>{
    const t=i/(list.length-1)
    const r=radiusMin+(vein?.392:.324)*Math.min(1,.23*length*(1-t))*(1-.36*t)
    return [...coordinates(p),+r.toFixed(3)]
  })
  result.unshift([...coordinates(center),radius])
  return vein?result.reverse():result
}

function reserve(occupied:number[][],path:number[][],skip=0) {
  for(let j=1+skip;j<path.length;j++){
    const a=xyz(path[j-1]),b=xyz(path[j])
    const n=Math.ceil(a.distanceTo(b)/.36)
    const r=Math.max(radius(path[j]),radius(path[j-1]))+.073
    for(let i=0;i<=n;i++)occupied.push([...a.clone().lerp(b,i/n).toArray(),r])
  }
}

export function connectBeds(goals:Goal[],geometry:Map<string,Triangle[]>,base:Channel[],motion?:Clearance) {
  const occupied:number[][]=[]
  const paths:Insertion[]=[]
  for(const [k,goal]of goals.entries()){
    const {name,side,input,output,artery,vein,bed,thin}=goal
    const skip=[name,...(name.startsWith('testis_')?['abdominal_muscles']:[])]
    const avoid=space([...geometry].filter(([key])=>!skip.includes(key)).flatMap(([,ts])=>ts))
    const inward=base[input],a=k===1?{...inward,stations:inward.stations.slice(goals[0].artery)}:inward
    const exchange=new CatmullRomCurve3(bed).getSpacedPoints(32)
      .map(p=>[...coordinates(p),thin?.066:.121])
    const tail=(drain:boolean)=>{
      const list=occupied.slice()
      reserve(list,drain?exchange.slice(0,-7):exchange.slice(7))
      return clearance(list,motion?(p,d)=>motion(p,avoid.gap(p,d)):avoid.gap)
    }
    const feed=routeTo(goal,false,a,tail(false))
    feed[feed.length-1]=exchange[0]
    reserve(occupied,feed)
    const drain=routeTo(goal,true,base[output],tail(true))
    drain[0]=exchange.at(-1)!
    reserve(occupied,exchange)
    reserve(occupied,drain)
    console.log(name,side,feed.length,drain.length)
    paths.push({input,output,artery,vein,feed,exchange,drain})
  }
  return paths
}
