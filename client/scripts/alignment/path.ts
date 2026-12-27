import { queue } from '../../src/viewer/queue.ts'
import { Vector3 } from 'three'

type Step={p:Vector3,id:number,total:number,cost:number,prev?:Step}
export type Clearance=(p:Vector3,limit:number)=>number

const directions=Array.from({length:27},(_,i)=>new Vector3(i%3-1,Math.floor(i/3)%3-1,Math.floor(i/9)-1))
  .filter(p=>p.lengthSq()).sort((a,b)=>a.lengthSq()-b.lengthSq())

// Distance to a fixed wall can decrease by at most the length of a step.
export function clearance(a:Vector3,b:Vector3,room:Clearance,limit:number,precision=.26) {
  const p=new Vector3(),d=a.distanceTo(b)
  const n=Math.max(1,Math.ceil(d/precision)),half=.5*d/n
  let nearest=limit+half
  for(let i=0;i<=n;i++)nearest=room(p.lerpVectors(a,b,i/n),nearest)
  return nearest-half
}

function bend(path:Vector3[],room:Clearance,r:number) {
  const p=new Vector3(),q=new Vector3()
  for(let pass=0;pass<12;pass++){
    for(let k=1;k<path.length-1;k++) {
      const i=pass%2?path.length-1-k:k
      const a=path[i-1],b=path[i],c=path[i+1]
      p.lerpVectors(a,c,.5).lerp(b,.36)
      if(p.distanceToSquared(b)<.0001)continue
      const cut=Math.min(r+.23,room(b,r+.23))
      if(room(p,cut)<cut)continue
      const valid=[a,c].every(side=>room(q.lerpVectors(p,side,.5),r)>=r)
      if(valid)b.copy(p)
    }
  }
}

function search(reference:Vector3[],room:Clearance,r:number,spacing:number,limit:number) {
  const start=reference[0],end=reference.at(-1)!
  const front=queue<Step>()
  const open=new Map<number,Step>(),closed=new Set<number>()
  const key=(p:Vector3)=>Math.round((p.x-start.x)/spacing)+2048*Math.round((p.y-start.y)/spacing)+4194304*Math.round((p.z-start.z)/spacing)
  const first={p:start,id:0,cost:0,total:start.distanceTo(end)}
  front.push(first)
  open.set(0,first)
  const q=new Vector3(),gaps=new Map<number,number>()
  while(front.heap.length&&closed.size<limit){
    const cur=front.pop()
    if(closed.has(cur.id))continue
    closed.add(cur.id)
    if(cur.p.distanceTo(end)<spacing*2.3&&clearance(cur.p,end,room,r,Math.min(.37,spacing*.45))>=r-.001) {
      const result=[end]
      for(let step:Step|undefined=cur;step;step=step.prev)if(step.p.distanceToSquared(end)>1e-5)result.push(step.p.clone())
      bend(result,room,r)
      return result.reverse()
    }
    for(const direction of directions) {
      const p=cur.p.clone().addScaledVector(direction,spacing)
      const id=key(p)
      if(closed.has(id))continue
      const length=direction.length()*spacing
      const old=open.get(id)
      if(old&&old.cost<=cur.cost+length)continue
      const gap=gaps.get(id)??room(p,r+2.1)
      gaps.set(id,gap)
      if(gap<r){
        closed.add(id)
        continue
      }
      let near=Infinity
      for(const v of reference)near=Math.min(near,p.distanceToSquared(v))
      if(near>35**2)continue
      const cost=cur.cost+length*(1+.00053*near+.055/(.25+gap-r))
      if(old&&old.cost<=cost)continue
      if(gap<r+length&&room(q.lerpVectors(cur.p,p,.5),r)<r)continue
      if(spacing<.69&&gap<r+length&&clearance(cur.p,p,room,r,spacing*.3)<r-.001)continue
      const next={p,id,prev:cur,cost,total:cost+1.87*p.distanceTo(end)}
      front.push(next)
      open.set(id,next)
    }
  }
}

export function route(reference:Vector3[],room:Clearance,r:number,budget=30000,spacing=Math.max(.69,Math.min(r,1.72))) {
  const path=search(reference,room,r,spacing,budget)
  if(!path)return
  const distance=[0]
  for(let i=1;i<path.length;i++)distance.push(distance[i-1]+path[i-1].distanceTo(path[i]))
  const length=distance.at(-1)!
  const sample=(n:number)=>Array.from({length:n+1},(_,j)=>{
    const x=length*j/n
    let k=1
    while(k<path.length-1&&distance[k]<x)k++
    const u=(x-distance[k-1])/(distance[k]-distance[k-1])
    return path[k-1].clone().lerp(path[k],u)
  })
  return {path,length,sample}
}
