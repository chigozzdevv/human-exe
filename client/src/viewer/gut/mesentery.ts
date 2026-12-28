import { Vector3 } from 'three'
import type { Channel, Station } from '../flow/walls.ts'
import { scatter, seed } from '../flow/particles.ts'

type Section=Station&{at:number}
type Path=Channel&{stations:Section[],resistance:number}
type Route={stations:Section[],share:number,limit:number}

function resistance(stations:Station[]) {
  let value=0
  for(let i=1;i<stations.length;i++){
    const a=stations[i-1],b=stations[i],r=a.radius,s=b.radius
    value+=a.p.distanceTo(b.p)*(r*r+r*s+s*s)/(3*(r*s)**3)
  }
  return value
}

// These parallel paths divide the terminal bed's flow without creating another blood reservoir.
export function intestinalBed(supply:Channel,index:number) {
  const fork=supply.stations.length-3
  const [start,bend,end]=supply.stations.slice(fork)
  const upstream={...supply,to:'intestinal',stations:supply.stations.slice(0,fork+1)}
  const axis=end.p.clone().sub(start.p).normalize()
  const radial=new Vector3(0,1,0)
  if(Math.abs(axis.y)>.8)radial.set(1,0,0)
  radial.cross(axis).normalize()
  const length=start.p.distanceTo(end.p)
  const scale=length*.223
  const links:Path[]=[]
  function link(from:string,to:string,stations:Section[]){
    const line={from,to,stations,names:supply.names,native:stations.slice(1).map(()=>-1),resistance:resistance(stations)}
    links.push(line)
    return line
  }
  function group(k:number){
    const normal=radial.clone().applyAxisAngle(axis,Math.PI*(k/3+.095))
    const side=normal.clone().cross(axis)
    const span=k===6?0:scale*(.645+.181*scatter(k))
    function point(at:number,r:number,n=0,d=0):Section {
      const p=at<.5?start.p.clone().lerp(bend.p,at*2):bend.p.clone().lerp(end.p,2*at-1)
      const offset=span*Math.sin(Math.PI*at)
      const twist=.223*Math.sin(5.4*at+k*3.5)
      p.addScaledVector(normal,offset*Math.cos(twist)+n*scale).addScaledVector(side,offset*Math.sin(twist)+d*scale)
      return {p,radius:r*scale,at}
    }
    const a='arteriole'+k,b='venule'+k
    const low=.246+.094*scatter(k+5),high=.66+.091*scatter(k+31)
    const left=point(low,.039),right=point(high,.043)
    const trunk=link(upstream.to,a,[point(0,.51),point(.148,.071),point(.074+low*.5,.053),left])
    const returnPath=link(b,supply.to,[right,point(.426+high*.5,.057),point(.852,.076),point(1,.53)])
    const route=(lane:number)=>{
      const ring=.177*lane
      const tilt=1.64*scatter(k+713)-.82
      const throat=.0069+.00345*scatter(57*k+16*lane)
      const stations=[left]
      for(let j=1;j<10;j++){
        // The central lane must pass through the registered turn, even between unequal forks.
        const u=j/10
        const at=k!==6?low+(high-low)*u:u<=.5?low+(.5-low)*2*u:.5+(high-.5)*(2*u-1)
        const lobe=Math.sin(Math.PI*u)
        const reach=ring*lobe
        const delta=lane?.014*(scatter(j+k*125+81*lane)-.5):0
        const angle=tilt+.34*Math.sin(5*u+k)
        const r=throat+.0065*(1-lobe)**2
        stations.push(point(at,r,reach*Math.sin(angle)+delta,reach*Math.cos(angle)))
      }
      stations.push(right)
      return link(a,b,stations)
    }
    const daughters=[route(-1),route(0),route(1)]
    const sum=daughters.reduce((s,v)=>s+1/v.resistance,0)
    const weight=1/(trunk.resistance+1/sum+returnPath.resistance)
    return daughters.map(link=>({
      stations:trunk.stations.slice(0,-1).concat(link.stations,returnPath.stations.slice(1)),
      share:weight/(link.resistance*sum),limit:0,
    }))
  }
  const routes:Route[]=Array.from({length:7},(_,k)=>group(k)).flat()
  const total=routes.reduce((s,v)=>s+v.share,0)
  let limit=0
  for(const route of routes){
    route.share/=total
    route.limit=limit+=route.share
  }
  if(Math.abs(limit-1)>1e-10||routes.some(r=>!(r.share>0)))throw Error('Invalid intestinal perfusion')
  function choose(id:number){
    const u=seed(id*37+9)
    return routes.find(r=>r.limit>=u)??routes.at(-1)!
  }
  function sample(route:Route,t:number,p:Vector3) {
    const row=route.stations
    let i=1
    while(i<row.length-1&&row[i].at<t)i++
    const a=row[i-1],b=row[i]
    const u=(t-a.at)/(b.at-a.at)
    p.lerpVectors(a.p,b.p,u)
    return a.radius+(b.radius-a.radius)*u
  }
  return {index,fork,links,routes,upstream,sample,choose}
}

export type IntestinalBed=ReturnType<typeof intestinalBed>
