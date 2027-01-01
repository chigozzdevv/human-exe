import { CatmullRomCurve3,Matrix4,Vector3 } from 'three'
import guides from '../../../../data/parameters/acini.json' with {type:'json'}
import acini from '../../../../data/parameters/lung.json' with {type:'json'}
import type { Body } from '#player'
import { cuff,type Surface } from '../flow/collar.ts'
import { steps } from '../flow/palette.ts'
import type { column } from '../flow/routes.ts'
import { plexus,reach } from './plexus.ts'

type Branch=ReturnType<typeof column>&{index:number,from:string}
const micron=1e-6

type Mouth={rim:number[],center:Vector3,axis:Vector3,station:Vector3}
export function acinarSite(branch:Branch,body:Body){
  const side=branch.from==='rLung'?'right':'left'
  const {point,route}=acini[body][side]
  const site=new Vector3().fromArray(point).multiplyScalar(.001)
  const near=new Vector3(),far=new Vector3()
  branch.sample(.31,near)
  branch.sample(.68,far)
  const x=far.clone().sub(near).normalize()
  const y=new Vector3(0,0,1).cross(x).normalize()
  const z=x.clone().cross(y)
  const frame=new Matrix4().makeBasis(x,y,z).scale(new Vector3().setScalar(micron)).setPosition(site)
  const ports=[.29,.72].map(time=>{
    const station=new Vector3()
    branch.sample(time,station)
    const layer=Math.floor(branch.stationAt(time))
    let plug:Mouth|undefined
    function open(points:Vector3[],j:number,row:number[],next:number[]){
      if(j!==layer)return
      let best=-Infinity,slot=-1
      const normal=new Vector3(),v=new Vector3()
      for(let k=0;k<row.length;k++){
        const l=(k+1)%row.length
        const rim=[row[k],row[l],next[l],next[k]]
        const center=new Vector3()
        for(const i of rim)center.add(points[i])
        center.multiplyScalar(.25)
        normal.subVectors(points[rim[2]],points[rim[0]]).cross(v.subVectors(points[rim[3]],points[rim[1]])).normalize()
        const score=normal.dot(v.subVectors(site,center).normalize())
        if(score>best){
          slot=k
          best=score
          plug={rim,center,axis:normal.clone(),station}
        }
      }
      return slot
    }
    function socket(){
      if(!plug)throw Error('Missing pulmonary capillary opening')
      return plug
    }
    return {open,socket,time}
  })
  const departure=guides.bronchioles[body][side],radiusRatio=guides.bronchioles.radiusRatio
  return {side,route,site,frame,x,y,z,ports,departure,radiusRatio,guides:guides[body][side],branch:branch.index}
}
export type AcinarSite=ReturnType<typeof acinarSite>

function acinarVessel(tap:AcinarSite,i:number){
  const {station,center,axis,rim}=tap.ports[i].socket()
  const side=i?1:-1
  const target=(d:number)=>new Vector3(side*d,0,0).applyMatrix4(tap.frame)
  const out=center.clone().addScaledVector(axis,.00068)
  const guide=out.clone().lerp(target(1350),.61)
  guide.addScaledVector(new Vector3().fromArray(tap.guides[i]),.001)
  const outer=new CatmullRomCurve3([center,out,guide,target(1320),target(818),target(reach)])
  outer.arcLengthDivisions=384
  const shaft=outer.getLength()
  const points=[station,center]
  const radius=[.000252,.000252]
  const steps=108
  for(let j=1;j<steps;j++){
    const t=1-(1-j/steps)**1.76
    points.push(outer.getPointAt(t))
    const d=(1-t)*shaft
    radius.push(13.6*micron+.0002384*(d/(shaft*.88+.12*d))**.894)
  }
  points.push(target(reach),target(142))
  radius.push(13.6*micron,4.64*micron)
  const path=new CatmullRomCurve3(i?points.slice().reverse():points)
  path.arcLengthDivisions=852
  const distances=[0]
  for(let j=1;j<points.length;j++)distances.push(distances[j-1]+points[j].distanceTo(points[j-1]))
  const length=distances.at(-1)!
  function sample(t:number,out:Vector3){
    const d=t*length
    let a=0,b=points.length-1
    while(b>a+1){
      const k=(a+b)>>1
      if(distances[k]>d)b=k
      else a=k
    }
    const w=(d-distances[a])/(distances[b]-distances[a])
    out.lerpVectors(points[a],points[b],w)
    return radius[a]+(radius[b]-radius[a])*w
  }
  return {points,rim,path,radius,length,sample}
}

export function extend(tap:AcinarSite,wall:Surface,labels:number[]){
  const ends=[acinarVessel(tap,0),acinarVessel(tap,1)]
  const template=plexus()
  const {points,index}=wall
  const capillaries=points.length,first=index.length
  const slots=new Map<number,number[]>()
  function vertex(p:Vector3,t:number){
    const id=points.push(p)-1
    const k=Math.round(steps*t)
    if(!slots.has(k))slots.set(k,[])
    slots.get(k)!.push(id)
    return id
  }
  for(let i=0;i<template.points.length;i++)
    vertex(template.points[i].clone().applyMatrix4(tap.frame),.417+.166*template.phases[i])
  for(const j of template.index)index.push(j+capillaries)
  const initial=points.length
  const axis=new Vector3(),u=new Vector3(),v=new Vector3()
  for(const [i,b]of ends.entries()){
    const start=tap.ports[i].time,end=i?.583:.417
    const n=b.points.length
    let rim=b.rim
    const sides=10
    let t=b.points[0].distanceTo(b.points[1])
    u.copy(points[rim[0]]).sub(b.points[1]).normalize()
    for(let j=1;j<n-2;j++){
      if(j>1)t+=b.points[j].distanceTo(b.points[j-1])
      axis.subVectors(b.points[j+1],b.points[j===1?1:j-1]).normalize()
      u.addScaledVector(axis,-u.dot(axis)).normalize()
      v.crossVectors(axis,u)
      const z=start+(end-start)*t/b.length
      const ring=Array.from({length:sides},(_,k)=>{
        const a=2*Math.PI*k/sides
        const p=b.points[j].clone().addScaledVector(u,b.radius[j]*Math.cos(a)).addScaledVector(v,b.radius[j]*Math.sin(a))
        // Both detail levels must pick the same seam diagonal.
        return vertex(p.set(Math.fround(p.x),Math.fround(p.y),Math.fround(p.z)),z)
      })
      cuff(wall,rim,ring)
      rim=ring
    }
    const target=template.cuffs[i].map(k=>k+capillaries).reverse()
    cuff(wall,rim,target)
  }
  for(let i=first;i<index.length;i+=3)labels.push(tap.branch)
  const bands=Array.from(slots.keys()).sort((a,b)=>a-b)
  const rows=bands.map(k=>slots.get(k)!)
  const phase=bands.map(k=>k/steps)
  const feeder=ends[0].path,returnPath=ends[1].path
  const transit=capillaryTransit(tap,ends)
  return {tap,feeder,returnPath,rows,phase,ends,first,capillaries,initial,last:points.length,limit:index.length,transit}
}
export type AcinarConnection=ReturnType<typeof extend>

function capillaryTransit(tap:AcinarSite,ends:ReturnType<typeof acinarVessel>[]){
  const bed=plexus().bed
  const paths=new Map<number,ReturnType<typeof bed.route>>()
  const direction=new Vector3()
  const [artery,vein]=tap.ports
  return (t:number,id:number,p:Vector3)=>{
    if(t<artery.time||t>vein.time)return
    if(t<.417)return ends[0].sample((t-artery.time)/(.417-artery.time),p)
    if(t>.583)return ends[1].sample((vein.time-t)/(vein.time-.583),p)
    const route=id%384
    if(!paths.has(route))paths.set(route,bed.route(route))
    paths.get(route)!.advect((t-.417)/.166,p,direction)
    p.applyMatrix4(tap.frame)
    return 4.59*micron
  }
}
