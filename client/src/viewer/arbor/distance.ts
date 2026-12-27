import { Vector3,type Triangle } from 'three'
import { queue } from '../queue.ts'

type Segment={
  key:string
  i:number
  record:{id:string,first:number}
  points:Vector3[]
  faces:Triangle[]
  indices:ArrayLike<number>
}

export function distances(part:Segment,source:Vector3,previous?:Int32Array){
  const {points,indices,record}=part
  const links=points.map(()=>[] as number[])
  const key=new Map<string,number>()
  for(const [i,p]of points.entries()){
    const name=p.toArray().map(x=>Math.round(x*1000)).join()
    const j=key.get(name)
    if(j===undefined)key.set(name,i)
    else {links[i].push(j);links[j].push(i)}
  }
  const values=new Float64Array(points.length).fill(Infinity)
  const pending=queue<{total:number,v:number}>()
  const add=(v:number,total:number,from=-1)=>{
    if(total>=values[v])return
    if(previous)previous[v]=from
    values[v]=total
    pending.push({v,total})
  }
  const q=new Vector3()
  let closest=Infinity,seed=-1
  for(let i=0;i<indices.length;i+=3) {
    const a=indices[i]-record.first,b=indices[i+1]-record.first,c=indices[i+2]-record.first
    links[a].push(b,c)
    links[b].push(c,a)
    links[c].push(a,b)
    const d=part.faces[i/3].closestPointToPoint(source,q).distanceToSquared(source)
    if(d<closest){seed=i;closest=d}
  }
  if(seed<0||closest>.00001)throw Error('Missing junction on '+part.key+' '+part.i)
  for(let j=0;j<3;j++){
    const v=indices[seed+j]-record.first
    add(v,points[v].distanceTo(source))
  }
  while(pending.heap.length){
    const {total,v}=pending.pop()!
    if(total>values[v])continue
    for(const other of links[v])add(other,total+points[v].distanceTo(points[other]),v)
  }
  let max=0
  for(const d of values){
    if(!Number.isFinite(d))throw Error('Broken wall topology on '+part.key+' '+part.i+' '+part.record.id)
    max=Math.max(max,d)
  }
  return {values,max}
}

export function interpolate(part:Segment,values:Float64Array,p:Vector3){
  let d=Infinity,value=0
  const q=new Vector3(),weight=new Vector3()
  for(const [i,f] of part.faces.entries()){
    const gap=f.closestPointToPoint(p,q).distanceToSquared(p)
    if(gap>=d||!f.getBarycoord(q,weight))continue
    d=gap
    const index=(k:number)=>part.indices[3*i+k]-part.record.first
    value=weight.x*values[index(0)]+weight.y*values[index(1)]+weight.z*values[index(2)]
    if(d<1e-12)break
  }
  if(d>.00001)throw Error('Lost vascular contact on '+part.i)
  return Math.max(0,value)
}
