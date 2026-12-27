import {CatmullRomCurve3,Vector3} from 'three'
import {seed} from '../flow/particles.ts'
import type {Site} from './site.ts'
import {perfusion} from '../flow/pressure.ts'
import {ease} from '../atlas/journey.ts'

export type TuftRoutes={
  inlet:number
  outlet:number
  routes:number[][][]
  contacts:{site:number[],path:number,fraction:number}[]
}
type Link={a:Vector3,b:Vector3,r:number,end:number}
const point=(x:number,y:number,z:number)=>new Vector3(x,y,z)
const curve=(...points:Vector3[])=>new CatmullRomCurve3(points)
const thetaStop=Math.PI-.17
const capsule=27.04

export const supplyTip=point(54.032536,92.494839,-21.8274)
export const returnTip=point(83,-77,-16)

function collect(mouth:Vector3){
  const q=Math.PI/3,r=32/(1+2*Math.sin(q))
  let path=[mouth,point(0,-33.5,0)]
  for(let i=0;i<=10;i++){
    const a=i*q/10
    path.push(point(r*(Math.cos(a)-1),-35-r*Math.sin(a),0))
  }
  for(let i=1;i<=25;i++){
    const a=-q+i*q/10
    path.push(point(-r*Math.cos(a),-67+r*(1-Math.sin(a)),ease(i,0,14)))
  }
  for(let i=1;i<=54;i++){
    const x=1.233*i,v=Math.max(0,(x-26)/40)
    path.push(point(x,-67+6*ease(v,0,1),1+v*v))
  }
  for(let j=0;j<3;j++)path=path.map((p,i)=>i&&i<path.length-1?
    p.clone().multiplyScalar(.5).addScaledVector(path[i-1],.25).addScaledVector(path[i+1],.25):p)
  const line=curve(...path)
  line.arcLengthDivisions=640
  return line
}

const mouth=point(0,-32,0)
export const proximal=collect(mouth)

function parallel(channels:CatmullRomCurve3[]){
  const links=channels.map(c=>({a:0,b:1,length:c.getLength(),flow:0}))
  perfusion(links,new Float64Array(2),0,1)
  return channels.map((c,i)=>({curve:c,share:links[i].flow}))
}

export function nephron(pattern:TuftRoutes,aff:CatmullRomCurve3,eff:CatmullRomCurve3) {
  if(aff.getPointAt(1).distanceTo(supplyTip)>.0001)throw Error('Unregistered afferent artery')
  const {inlet,outlet,routes,contacts}=pattern
  if(!routes?.length||!contacts?.length)throw Error('Missing renal capillary routes')
  const loops=parallel(routes.map(row=>{
    const pts=row.map(p=>new Vector3(...p))
    if(pts[0].distanceTo(aff.getPointAt(inlet))>.001||pts.at(-1)!.distanceTo(eff.getPointAt(outlet))>.001)
      throw Error('Unregistered glomerular blood path')
    aff.getPointAt(inlet,pts[0])
    eff.getPointAt(outlet,pts.at(-1)!)
    return curve(...pts)
  }))
  const openings=contacts.map(({path,site,fraction})=>{
    const location=new Vector3(...site)
    const inner=loops[path].curve.getPointAt(fraction)
    const theta=Math.acos(location.y/location.length()),phi=Math.atan2(location.x,location.z)
    if(location.distanceTo(inner)>8.01||location.length()>=capsule)throw Error('Unregistered glomerular pore')
    return {path,fraction,location,theta,phi,inner}
  })
  const drain=proximal

  const fork=point(-37,-33,1.2),merge=point(51,-73,-6)
  const stem=curve(eff.getPointAt(1),point(-37,-19,2),fork)
  const returns=parallel([
    curve(fork,point(-36,-54,5),point(-25,-72,5),point(-8,-77.6,4),
      point(0,-77.6,4),point(12,-77.6,4),point(24,-77.6,4),point(38,-77.6,4),merge),
    curve(fork,point(-23,-43,-6),point(-10,-53,-11),point(4,-56,-7),
      point(19,-56,-6),point(33,-57,-9),point(43,-62,-12.5),merge),
  ])
  const vein=curve(merge,point(61,-75,-9),returnTip)
  const links:Link[]=[]
  function wall(c:CatmullRomCurve3,r:number,end=r){
    const p=c.getSpacedPoints(Math.ceil(c.getLength()/1.9))
    const size=(i:number)=>r+(end-r)*i/(p.length-1)
    for(let i=1;i<p.length;i++)links.push({a:p[i-1],b:p[i],r:size(i-1),end:size(i)})
  }
  wall(stem,3.04,2.61)
  for(const leg of returns)wall(leg.curve,1.74)
  wall(vein,2.69,3.3)
  const start=aff.getLength()*(1-inlet)
  const ending=eff.getLength()*(1-outlet)
  const paths=loops.flatMap((loop,i)=>returns.map((branch,j)=>{
    const share=loop.share*branch.share
    const endLoop=start+loop.curve.getLength()*.281/loop.share
    const endEff=endLoop+ending
    const endStem=endEff+stem.getLength()
    const reunion=endStem+branch.curve.getLength()*.597/branch.share
    const length=reunion+vein.getLength()
    function blood(distance:number,p:Vector3){
      if(distance<=start)return aff.getPointAt(1-(1-inlet)*(distance/start),p)
      if(distance<=endLoop)return loop.curve.getPointAt((distance-start)/(endLoop-start),p)
      if(distance<=endEff)return eff.getPointAt(outlet+(1-outlet)*(distance-endLoop)/ending,p)
      if(distance<=endStem)return stem.getPointAt((distance-endEff)/(endStem-endEff),p)
      if(distance<=reunion)return branch.curve.getPointAt((distance-endStem)/(reunion-endStem),p)
      return vein.getPointAt(Math.min(1,(distance-reunion)/(length-reunion)),p)
    }
    return {blood,share,i,j,length,start,endLoop,endEff,endStem,reunion}
  }))
  const neck=point(0,0,0)
  function filtration(k:number,t:number,p:Vector3) {
    const {path,fraction,inner,location,theta,phi}=openings[k%openings.length]
    if(t<.102)return loops[path].curve.getPointAt(fraction-.071*(1-t/.102),p)
    if(t<.18)return p.lerpVectors(inner,location,(t-.102)/.078)
    if(t<.223)return p.copy(location).setLength(location.length()+(capsule-location.length())*(t-.18)/.043)
    if(t<.407){
      const u=(t-.223)/.184
      return p.setFromSphericalCoords(capsule,theta+(thetaStop-theta)*u,phi+.046*Math.sin(Math.PI*u+k)*u*(1-u))
    }
    neck.setFromSphericalCoords(capsule,thetaStop,phi)
    if(t<.475)return p.lerpVectors(neck,mouth,(t-.407)/.068)
    return drain.getPointAt(Math.min(1,(t-.475)/.525),p)
  }
  const discharge=returns[0].curve
  function recovery(x:number) {
    const find=(c:CatmullRomCurve3,from:number,to:number)=>{
      for(let i=0;i<26;i++){
        const t=.5*(from+to)
        if(c.getPointAt(t).x<x)from=t
        else to=t
      }
      return .5*(from+to)
    }
    const t=find(drain,.23,.91),s=find(discharge,.19,.87)
    const a=drain.getPointAt(t),b=discharge.getPointAt(s)
    const start=.475+t*.525
    const middle=a.clone().lerp(b,.51)
    middle.z+=1.96
    const exchange=curve(a,middle,b)
    function sample(k:number,u:number,p:Vector3){
      if(u<start)return filtration(k,u,p)
      if(u<start+.106)return exchange.getPointAt((u-start)/.106,p)
      const distal=(u-start-.106)/(1-start-.106)
      if(distal<.69)return discharge.getPointAt(s+(1-s)*distal/.69,p)
      return vein.getPointAt(Math.min(1,(distal-.69)/.31),p)
    }
    return {sample,start,a,b,t,s}
  }
  const exchanges=Array.from({length:82},(_,i)=>recovery(1+22*i/81))
  return {pattern,paths,links,drain,aff,eff,loops,returns,vein,stem,openings,exchanges,filtration}
}
export type Nephron=ReturnType<typeof nephron>

export function renalTransit({paths}:Nephron){
  const start=paths[0].start
  const cap=start+232
  const outlet=cap+paths[0].endStem-paths[0].endLoop
  const reunion=outlet+133
  const length=reunion+paths[0].length-paths[0].reunion
  const weights:number[]=[]
  let sum=0
  for(const path of paths)weights.push(sum+=path.share)
  function lane(ordinal:number){
    const t=seed(11*ordinal+1)*sum
    return paths[weights.findIndex(w=>w>t)]??paths.at(-1)!
  }
  function place(q:number,index:number,p:Vector3,site?:Site){
    if(site&&q<0)return site.extend('inlet',-q,p)
    if(site&&q>length)return site.extend('outlet',q-length,p)
    const path=lane(index)
    const distance=q<=start?q:q<=cap?start+(q-start)*(path.endLoop-start)/(cap-start):
      q<=outlet?path.endLoop+q-cap:q<=reunion?
        path.endStem+(q-outlet)*(path.reunion-path.endStem)/(reunion-outlet):path.reunion+q-reunion
    return path.blood(distance,p)
  }
  const count=Math.floor(length/3.62)
  function particles(seconds:number,site:Site,visit:(v:Vector3,t:number,id:number,row:number)=>void){
    const span=length/count
    const skipped=Math.ceil((site.lengths.inlet+length+site.lengths.outlet)/(span*88))
    const time=seconds*71/span+.45
    const from=Math.ceil((time-(length+site.lengths.outlet)/span)/skipped)
    const to=Math.floor((time+site.lengths.inlet/span)/skipped)
    const q=new Vector3()
    for(let i=from;i<=to;i++){
      const id=i*skipped
      const distance=(time-id)*span
      place(distance,id,q,site).applyMatrix4(site.world)
      visit(q,ease(distance,start,cap),id,Math.floor(seconds*71/span)-id)
    }
  }
  return {start,cap,length,lane,place,count,particles}
}
