import { CatmullRomCurve3, Vector3 } from 'three'
import { route, type Clearance } from '../alignment/path.ts'
import { mm, coordinates } from './space.ts'
import { pelvis } from './config.ts'
import type { Channel } from '../../src/viewer/flow/walls.ts'
import type { Junction } from '../../src/viewer/flow/iliac.ts'
import type { Body } from '#player'

const xyz=(row:number[])=>new Vector3(...row.slice(0,3))

export function branch(parent:Channel,at:number,towards:Vector3,room:Clearance){
  const ring=parent.stations
  const center=mm(ring[at].p),radius=ring[at].radius*1000
  const tangent=mm(ring[at+1].p).sub(mm(ring[at-1].p)).normalize()
  const axis=towards.clone().sub(center).normalize()
  let score=-Infinity,out:Vector3|undefined
  for(let i=0;i<256;i++){
    const v=new Vector3().setFromSphericalCoords(1,Math.acos(2*(i+.5)/256-1),i*2.39996323)
    const angle=Math.abs(v.dot(tangent))
    if(angle>.69)continue
    const p=center.clone().addScaledVector(v,Math.max(3,radius+2.15))
    const gap=room(p,2)
    if(gap<1.14)continue
    const value=v.dot(axis)-.42*angle+.15*gap
    if(value>score){out=p;score=value}
  }
  if(!out)throw Error('No open junction at '+parent.from+' '+at)
  return {center,out,radius}
}

export const smooth=(points:Vector3[],room:Clearance,required:number)=>{
  for(let pass=0;pass<14;pass++)for(let k=1;k<points.length-1;k++){
    const i=pass%2?k:points.length-1-k
    const p=points[i-1].clone().lerp(points[i+1],.5).lerp(points[i],.21)
    if(room(p,required)>=required)points[i]=p
  }
  return points
}

export function supply(body:Body,base:Channel[],film:boolean,clear:Clearance) {
  const occupied:{p:Vector3,r:number}[]=[]
  function room(p:Vector3,limit:number) {
    let d=clear(p,limit)
    for(const q of occupied){
      const x=p.distanceToSquared(q.p)
      if(x<(d+q.r)**2)d=Math.max(0,Math.sqrt(x)-q.r)
    }
    return d
  }
  function reserve(path:number[][]){
    for(let i=1;i<path.length;i++){
      const a=xyz(path[i-1]),b=xyz(path[i]),n=Math.ceil(a.distanceTo(b)/.51)
      const r=Math.max(path[i][3],path[i-1][3])+.12
      for(let j=0;j<n;j++)occupied.push({p:a.clone().lerp(b,j/n),r})
    }
  }
  const connections:Junction[]=[]
  for(let k=0;k<2;k++){
    const {artery,vein,side,bed,location}=pelvis(body,k,film)
    const line=new CatmullRomCurve3(bed)
    const exchange=line.getSpacedPoints(20).map(p=>[...coordinates(p),.26])
    const ends=[bed[0],bed.at(-1)!]
    const paths=[false,true].map((returning,i)=>{
      const wall=base.find(b=>returning?b.from===side+'Ankle':b.to===side+'Foot')!
      const foot=ends[i]
      const guide=body==='female'?
        [location(31,910,-42-i*5),location(27,887,-56-i*4),location(18,878+2*i,-50+i)]:
        [location(34,903,-49-i*5),location(24,874,-53-i*5),location(16,856+4*i,-49+i)]
      const tail=returning?exchange.slice(0,-2):exchange.slice(2)
      const pointsToAvoid=tail.map(xyz)
      const channel=(p:Vector3,limit:number)=>{
        let d=room(p,limit)
        for(const q of pointsToAvoid)d=Math.min(d,p.distanceTo(q)-.38)
        return d+Math.max(0,.62-p.distanceTo(foot)*.095)
      }
      const {center,out,radius}=branch(wall,returning?vein:artery,guide[0],channel)
      const end=body==='female'&&k===1&&returning?location(10.2,889.5,-44.3):foot
      const ref=new CatmullRomCurve3([out,...guide,end]).getSpacedPoints(55)
      const best=route(ref,channel,.98,22000)
      if(!best)throw Error('No route from '+center.toArray()+' to '+foot.toArray()+' gap '+channel(foot,2))
      const points=smooth(best.sample(Math.ceil(best.length/1.56)),channel,1.02)
      if(end!==foot)points.push(foot)
      const fitted=new CatmullRomCurve3(points)
      const path=fitted.getSpacedPoints(Math.ceil(fitted.getLength()/1.46)).map((p,i,list)=>{
        const t=i/(list.length-1)
        const r=.26+(returning?.52:.42)*Math.min(1,4*(1-t))*(1-.42*t)
        return [...coordinates(p),+r.toFixed(3)]
      })
      path.unshift([...coordinates(center),radius])
      reserve(path)
      return returning?path.reverse():path
    })
    reserve(exchange)
    connections.push({artery,vein,feed:paths[0],exchange,drain:paths[1]})
  }
  return connections
}
