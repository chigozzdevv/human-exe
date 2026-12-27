import { Vector3 } from 'three'
import { decode } from '../geometry.ts'
import type { Channel, Station } from './walls.ts'
import { seed } from './particles.ts'

type Node=Station&{
  id:number
  parent:number
  root:number
  flow:number
  distance:number
  span:number
  time:number
  degree:number
}

type Territory={airway:number,limbs:Node[]}
type Branch=Channel&{index:number}

function node(p:Vector3,id:number,parent:number,root:number):Node {
  return {id,parent,p,root,radius:0,degree:0,flow:0,distance:0,span:0,time:root}
}

function schedule(nodes:Node[],territories:Territory[]) {
  for(const {limbs}of territories)for(const v of limbs)v.flow++
  const neighbors=nodes.map(()=>new Set<Node>())
  for(const {limbs} of territories)for(let i=1;i<limbs.length;i++){
    const a=limbs[i-1],b=limbs[i]
    neighbors[a.id].add(b)
    neighbors[b.id].add(a)
  }
  for(let i=2;i<nodes.length;i++){
    const v=nodes[i]
    v.radius=.000138*Math.cbrt(v.flow)
  }
  const u=new Vector3(),d=new Vector3()
  for(const v of nodes)if(v.degree>2){
    const fork=neighbors[v.id]
    for(const a of fork)for(const b of fork)if(a!==b){
      u.subVectors(a.p,v.p)
      d.subVectors(b.p,v.p)
      const limit=u.length()*.79*Math.sin(u.angleTo(d)*.5)
      a.radius=Math.min(a.radius,limit)
    }
  }
  for(let i=nodes.length-1;i>=2;i--){
    const v=nodes[i]
    if(!v.flow)throw Error('Pulmonary branch has no perfused region')
    const parent=nodes[v.parent]
    v.distance=v.p.distanceTo(parent.p)*v.radius**2/v.flow
    if(v.distance<=0)throw Error('Zero-length pulmonary branch')
    parent.span=Math.max(parent.span,v.distance+v.span)
  }
  const share=1/(territories.length+1)
  for(const v of nodes){
    if(v.parent<0)v.flow++
    v.flow*=share
    if(v.parent<0)continue
    const parent=nodes[v.parent]
    const end=v.root===0?.417:.583
    v.time=parent.time+(end-parent.time)*v.distance/(v.span+v.distance)
  }
  return share
}

function visit(records:Int16Array,branch:Branch){
  const [count,n]=records
  if(count<4||n<1||records.length!==2+(count-2)*4+n*3)throw Error('Incomplete pulmonary territories')
  const nodes=[node(branch.stations[0].p,0,-1,0),node(branch.stations.at(-1)!.p,1,-1,1)]
  let at=2
  while(nodes.length<count){
    const parent=records[at++],prev=nodes[parent]
    if(!prev)throw Error('Detached pulmonary branch')
    const p=new Vector3(records[at++],records[at++]+120000,records[at++]).multiplyScalar(1e-5)
    const v=node(p,nodes.length,parent,prev.root)
    v.degree=1
    prev.degree++
    nodes.push(v)
  }
  function chain(first:number,root:number) {
    const tip=nodes[first]
    if(!tip||tip.root!==root||first<2)throw Error('Wrong pulmonary connection')
    tip.degree++
    const list:Node[]=[]
    for(let v=tip;v;v=nodes[v.parent])list.push(v)
    return list
  }
  const territories:Territory[]=[]
  const tips=new Set<number>()
  while(at<records.length){
    const airway=records[at++]
    if(airway<0||tips.has(airway))throw Error('Invalid gas exchange region')
    tips.add(airway)
    const a=chain(records[at++],0)
    const b=chain(records[at++],1)
    territories.push({airway,limbs:a.reverse().concat(b)})
  }
  const share=schedule(nodes,territories)
  return {nodes,territories,share}
}

function bundle(branch:Branch,nodes:Node[],territories:Territory[]){
  const name=(v:Node)=>v.id===0?branch.from:v.id===1?branch.to:branch.from+'_'+v.id
  const built:Channel[]=[]
  const stretches:Node[][]=[]
  const assigned=new Set<number>()
  for(const {limbs}of territories){
    let start=0
    for(let i=1;i<limbs.length;i++){
      const b=limbs[i]
      if(b.degree===2)continue
      const a=limbs[start]
      const key=a.id*nodes.length+limbs[start+1].id
      if(!assigned.has(key)){
        const path=limbs.slice(start,i+1)
        for(let j=1;j<path.length;j++){
          if(path[j-1].time>=path[j].time)throw Error('Invalid pulmonary transit time')
        }
        const stations=path.map(({p,radius},j)=>{
          const inner=path[j===0?1:j-1]
          const limit=j===0||j===path.length-1?inner.radius:radius
          return {p,radius:radius===0?inner.radius:limit===0?radius:Math.min(radius,limit)}
        })
        built.push({from:name(a),to:name(b),stations,native:[],names:branch.names})
        stretches.push(path)
        assigned.add(key)
      }
      start=i
    }
  }
  return {built,stretches}
}

export function pulmonaryRoutes(packed:string,branch:Branch) {
  const {nodes,territories,share}=visit(new Int16Array(decode(packed).buffer),branch)
  const {built,stretches}=bundle(branch,nodes,territories)
  const count=territories.length
  const returnSite=branch.stations.at(-1)!
  const sample=(region:number,u:number,p:Vector3)=>{
    const {limbs}=territories[region]
    let left=0,right=limbs.length-1
    while(right-left>1){
      const k=(left+right)>>1
      if(limbs[k].time>u)right=k
      else left=k
    }
    const a=limbs[left],b=limbs[right]
    const t=Math.max(0,Math.min(1,(u-a.time)/(b.time-a.time)))
    const radius=a.radius||Math.min(branch.stations[0].radius,b.radius)
    p.lerpVectors(a.p,b.p,t)
    return radius+t*((b.radius||Math.min(radius,returnSite.radius))-radius)
  }
  const distribute=(id:number)=>Math.floor(seed(id*31+7)*(count+1))-1
  return {branch:branch.index,share,territories,nodes,built,stretches,sample,distribute}
}

export type PulmonaryRoutes=ReturnType<typeof pulmonaryRoutes>
