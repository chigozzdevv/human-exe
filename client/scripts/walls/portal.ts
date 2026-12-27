import { Box3, Vector3, type Mesh } from 'three'
import { backbone, column } from '../../src/viewer/flow/routes.ts'
import { clearance } from '../alignment/path.ts'
import type { space } from './space.ts'

type Channels=ReturnType<typeof backbone>
type Obstacle=Awaited<ReturnType<typeof space>>[number]
const point=new Vector3(),normal=new Vector3(),v=new Vector3(),axis=new Vector3()

function bounds(channels:Channels,line:Channels[number],walls:Obstacle[]){
  const stations=line.stations
  const points=stations.map(v=>v.p.clone().multiplyScalar(1000))
  const zone=new Box3().setFromPoints(points).expandByScalar(8)
  const near=walls.filter(w=>zone.intersectsBox(w.bounds))
  const others=channels.filter(c=>c!==line).flatMap(c=>{
    const spans=[]
    for(let j=1;j<c.stations.length;j++){
      const a=c.stations[j-1],b=c.stations[j]
      const x=a.p.clone().multiplyScalar(1000),y=b.p.clone().multiplyScalar(1000)
      if(!(zone.containsPoint(x)||zone.containsPoint(y)))continue
      if([x,y].some(p=>p.distanceTo(points[0])<.001||p.distanceTo(points.at(-1)!)<.001))continue
      spans.push({x,y,r:1000*Math.max(a.radius,b.radius)})
    }
    return spans
  })
  function room(p:Vector3,d:number){
    for(const w of near)if(w.bounds.distanceToPoint(p)<d)d=w.hull.nearest(p,point,normal,d)
    for(const {x,y,r}of others){
      axis.subVectors(y,x)
      const t=v.subVectors(p,x).dot(axis)/axis.lengthSq()
      const distance=v.addScaledVector(axis,-Math.max(0,Math.min(1,t))).length()
      if(distance<=r)return 0
      d=Math.min(d,distance-r)
    }
    return d
  }
  const limits=stations.map(()=>.004)
  for(let i=1;i<points.length;i++){
    const cap=.00083*clearance(points[i-1],points[i],room,5,.086)
    for(const j of [i-1,i])limits[j]=Math.min(limits[j],Math.max(stations[j].radius,cap))
  }
  return limits
}

// Redistribute the fitted volume along a branch while retaining its joins and tissue clearance.
export function portal(id:string,parts:Map<string,Mesh>,walls:Obstacle[]){
  const channels=backbone(id,parts)
  for(const [index,line]of channels.entries()){
    if(line.to!=='portal'&&line.from!=='portal')continue
    const limits=bounds(channels,line,walls)
    const {stations,volumeMl}=line
    const last=stations.length-1
    const locked=(i:number)=>i===0||i===last||i===1&&line.from==='gut'
    const uniform=(r:number)=>{
      const radii=stations.map(({radius},i)=>locked(i)?radius:Math.min(r,limits[i]))
      for(const dir of [1,-1])for(let i=1;i<=last;i++){
        const j=dir===1?i:last-i
        if(locked(j))continue
        const distance=stations[j].p.distanceTo(stations[j-dir].p)
        radii[j]=Math.min(radii[j],radii[j-dir]+.068*distance)
      }
      return column(stations.map(({p},i)=>({p,radius:radii[i]})))
    }
    let lo=0,hi=Math.max(...limits)
    if(uniform(hi).volumeMl<volumeMl)continue
    for(let k=0;k<32;k++){
      const mid=(lo+hi)/2
      if(uniform(mid).volumeMl>volumeMl)hi=mid
      else lo=mid
    }
    const fit=uniform(hi)
    for(const s of fit.stations)s.radius=Math.round(s.radius*1e6)*1e-6
    const rounded=column(fit.stations)
    if(Math.abs(rounded.volumeMl-volumeMl)>.001)throw Error('Portal volume drift in '+id)
    channels[index]={...line,...rounded}
  }
  return channels
}
