import { Vector3 } from 'three'
import type { VascularModel } from '../../src/viewer/flow/routes.ts'
import type { Arbor,Link,Station } from '../../src/viewer/arbor/graft.ts'
import type { Parent } from './topology.ts'
import type { Segment } from './parts.ts'
import type { fitSpace } from './space.ts'
import { perfusion } from './perfusion.ts'
import { distances,interpolate } from '../../src/viewer/arbor/distance.ts'

type Edge=VascularModel['branches'][number]
type Travel={edge:Edge,entry:number,exit:number,extent:number,origin:number,join?:{at:number,route:Travel}}
type Profile={part:Segment,values:Float64Array,travel:Travel,link:Link}

function project(edge:Edge,p:Vector3){
  const point=p.clone().multiplyScalar(.001)
  const delta=new Vector3(),v=new Vector3()
  let distance=Infinity,entry=0,volume=0
  for(let i=1;i<edge.stations.length;i++){
    const a=edge.stations[i-1],b=edge.stations[i]
    delta.subVectors(b.p,a.p)
    const t=Math.max(0,Math.min(1,v.subVectors(point,a.p).dot(delta)/delta.lengthSq()))
    const d=v.lerpVectors(a.p,b.p,t).distanceToSquared(point)
    const segment=(f:number,r:number)=>f*delta.length()*(a.radius*a.radius+a.radius*r+r*r)
    if(d<distance){
      distance=d
      entry=volume+segment(t,a.radius*(1-t)+b.radius*t)
    }
    volume+=segment(1,b.radius)
  }
  return entry/volume
}

export function shares(tree:Parent[],parts:Segment[]){
  const split=new Map<number,number>()
  const weight=parts.map(p=>p.radius**3)
  for(const {parent,child}of tree)split.set(parent,(split.get(parent)??0)+weight[child])
  const share=new Float64Array(tree.length)
  for(const {parent,child}of tree){
    share[child]=(parent<0?1:share[parent])*weight[child]/split.get(parent)!
  }
  return share
}

function lengthen(path:Station[],start:number,scale:number){
  let at=start
  path[0][4]=start
  for(let i=1;i<path.length;i++){
    const p=path[i-1],q=path[i]
    if(i>1&&i<path.length-1)at+=scale*Math.hypot(q[0]-p[0],q[1]-p[1],q[2]-p[2])
    q[4]=at
  }
  return at
}

function normalize({part,link,travel,values}:Profile,field:Uint16Array){
  const {entry,exit,extent}=travel
  let low=Infinity,high=-Infinity
  for(const t of values){
    low=Math.min(low,t)
    high=Math.max(high,t)
  }
  if(link.sleeve)low=Math.min(low,link.sleeve[0][4])
  if(!(extent>0&&high>low&&low>=0&&high<=extent*1.00000001))throw Error('Invalid transit on branch '+part.i)
  link.transit=[entry,exit,low/extent,high/extent]
  if(travel.origin)link.origin=travel.origin
  const mark=(t:number)=>Math.round(65535*(t-low)/(high-low))
  for(let i=0;i<values.length;i++)field[part.record.first+i]=mark(values[i])
  if(link.sleeve)for(const row of link.sleeve)row[4]=mark(row[4])
}

const store=(v:Vector3)=>v.toArray().map(x=>Math.round(x*1e6)*1e-6)
export function field(network:VascularModel,parts:Segment[],tree:Parent[],tier:'full'|'light',fit:ReturnType<typeof fitSpace>,fractions:Float64Array) {
  const profiles=new Map<number,Profile>()
  const order:string[]=[],sizes=new Map<string,number>()
  for(const p of parts){
    if(!sizes.has(p.key))order.push(p.key)
    sizes.set(p.key,p.record.first+p.record.count)
  }
  const samples=new Map(order.map(k=>[k,new Uint16Array(sizes.get(k)!)]))
  for(const row of tree){
    const {child,parent,route}=row
    const joint=row[tier],part=parts[child],edge=network.branches[route]
    const from=new Vector3().fromArray(joint.end),to=new Vector3().fromArray(joint.start)
    const inbound=part.vein&&(edge.from!=='portal'||!/portal vein/i.test(part.label))
    const root=profiles.get(parent)
    const exit=inbound?0:1
    const shared=root?.travel.exit===exit
    const travel:Travel=shared?root.travel:{edge,entry:project(edge,from),exit,extent:0,origin:0}
    const link:Link={patch:child,parent,route,share:fractions[child],transit:[0,0,0,0],source:row.match,atParent:store(from),atPatch:store(to)}
    let start=root?interpolate(root.part,root.values,from):0
    if(root&&!shared){
      travel.join={at:start,route:root.travel}
      start=0
    }
    const scale=1/Math.cbrt(link.share)
    if(joint.gap>1e-5){
      const encased=parent<0&&part.record.reconstructed&&edge.stations.some(v=>part.wall.inside(v.p.clone().multiplyScalar(1000)))
      if(encased)link.enclosed=true
      else{
        const width=Math.min(part.radius,root?.part.radius??2.4)
        const radius=Math.min(1.7,.82*width,Math.max(.13,2.4*joint.gap))
        const sleeve=fit(joint,radius)
        link.sleeve=sleeve
        start=lengthen(sleeve,start,scale)
      }
    }
    const {values,max}=distances(part,to)
    for(let i=0;i<values.length;i++)values[i]=start+scale*values[i]
    travel.extent=Math.max(travel.extent,start+scale*max)
    profiles.set(child,{part,values,travel,link})
  }
  // Redistribute each parent signal over its own branches without adding another blood pool.
  for(const block of profiles.values()){
    const {travel}=block
    if(travel.join){
      // Blood enters the portal trunk from a gastric tributary before flowing toward the liver.
      const {at,route}=travel.join
      const u=at/route.extent
      travel.entry=route.entry+u*(route.exit-route.entry)
      travel.origin=route.origin+(route.exit?u:-u)
      delete travel.join
    }
    normalize(block,samples.get(block.part.key)!)
  }
  const links=[...profiles.values()].map(q=>q.link)
  perfusion(network.body,parts,links)
  const fields=Object.fromEntries([...samples].map(([key,values])=>[key,Buffer.from(values.buffer).toString('base64')]))
  return {order,links,fields} satisfies Arbor
}
