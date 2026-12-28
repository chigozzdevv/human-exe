import { poolSamples } from './contents.ts'
import { dilation } from './deform.ts'
import { ShapeUtils, Vector2, Vector3 } from 'three'
import type { Tract } from './fit.ts'

const stride=2**24
const pair=(a:number,b:number)=>a*stride+b
const key=(a:number,b:number)=>a<b?pair(a,b):pair(b,a)

export function openings(indices:Uint16Array|Uint32Array) {
  const edges=new Set<number>()
  for(let i=0;i<indices.length;i+=3) for(let j=0;j<3;j++) {
    const a=indices[i+j],b=indices[i+(j+1)%3]
    if(!edges.delete(pair(b,a))) edges.add(pair(a,b))
  }
  const next=new Map<number,number>()
  for(const edge of edges) next.set(Math.floor(edge/stride),edge%stride)
  if(edges.size!==next.size) throw Error('Forked lumen boundary')
  const result:number[][]=[]
  while(next.size) {
    const start=next.keys().next().value!
    const loop:number[]=[]
    let i=start
    do {
      loop.push(i)
      const b=next.get(i)
      if(b===undefined) throw Error('Broken lumen boundary')
      next.delete(i)
      i=b
    } while(i!==start)
    result.push(loop)
  }
  return result
}

function crossSection(points:Vector3[],faces:number[],height:number) {
  const hits=new Map<number,Vector3>(),next=new Map<number,number>()
  for(let i=0;i<faces.length;i+=3) {
    let left=-1,right=-1
    for(let j=0;j<3;j++) {
      const a=faces[i+j],b=faces[i+(j+1)%3]
      const p=points[a],q=points[b]
      if((p.y<height)===(q.y<height)) continue
      const edge=key(a,b)
      if(!hits.has(edge)) hits.set(edge,p.clone().lerp(q,(height-p.y)/(q.y-p.y)))
      if(p.y<height) left=edge
      else right=edge
    }
    if(left>=0 && right>=0) next.set(left,right)
  }
  const triangles:Vector3[]=[]
  while(next.size) {
    const start=next.keys().next().value!
    const chain:Vector3[]=[]
    let i=start
    do {
      const b=next.get(i)
      if(b===undefined) throw Error('Open liquid interface')
      chain.push(hits.get(i)!)
      next.delete(i)
      i=b
    } while(i!==start)
    const path=chain.map(p=>new Vector2(p.x,p.z))
    for(const face of ShapeUtils.triangulateShape(path,[])) for(const j of face) triangles.push(chain[j])
  }
  return triangles
}

export function reservoirVolume(points:Vector3[],faces:number[],level:number) {
  let total=0
  for(let i=0;i<faces.length;i+=3) {
    const p=points[faces[i]],q=points[faces[i+1]],r=points[faces[i+2]]
    const area=.5*((q.x-p.x)*(r.z-p.z)-(q.z-p.z)*(r.x-p.x))
    const a=Math.min(p.y,q.y,r.y)
    if(level<=a) continue
    const c=Math.max(p.y,q.y,r.y),sum=p.y+q.y+r.y,b=sum-c-a
    // Integrate the positive pressure head over the projected part of this triangle.
    const head=level>=c ? level-sum/3 : level<=b
      ? (level-a)**3/(3*(b-a)*(c-a))
      : level-sum/3+(c-level)**3/(3*(c-b)*(c-a))
    total+=area*head
  }
  return total*1e6
}

export const expansion=(ml:number)=>Math.min(1,ml/1050)

export function storage(tract:Tract) {
  const {positions,surfaces,groups}=tract
  const geometry=surfaces[1].geometry
  const vertices=groups[1]
  const loop=Array.from(new Set(vertices))
  const points=loop.map(i=>new Vector3().fromBufferAttribute(positions,i))
  const mapping=new Map(loop.map((k,i)=>[k,i]))
  const index=Array.from(vertices,i=>mapping.get(i)!)
  const cuts=openings(vertices)
  if(cuts.length!==2) throw Error('Unrecognized gastric openings')
  for(const rim of cuts) {
    const center=new Vector3()
    for(const v of rim) center.add(points[mapping.get(v)!])
    center.divideScalar(rim.length)
    const n=points.push(center)-1
    for(let i=0;i<rim.length;i++) index.push(n,mapping.get(rim[(i+1)%rim.length])!,mapping.get(rim[i])!)
  }
  const {offset,current,route,update,rings}=dilation(tract)
  const outlet={current,rings:rings.filter(row=>tract.axis.getW(row[0])>=31)}
  geometry.setAttribute('expand',offset)
  const moved=points.map((p,j)=>current[loop[j]]??p)
  const pool=poolSamples(moved,index)
  function state(ml:number,time:number,gate:number) {
    if(!(ml>=0 && Number.isFinite(ml+time+gate))) throw RangeError('Invalid gastric volume')
    const distention=expansion(ml)
    update(distention,time,gate)
    let lo=Infinity,hi=-Infinity
    for(let i=0;i<loop.length;i++) {
      const p=moved[i]
      lo=Math.min(lo,p.y)
      hi=Math.max(hi,p.y)
    }
    const bottom=lo
    const capacity=reservoirVolume(moved,index,hi)
    if(ml>capacity)throw RangeError('Liquid exceeds the fitted stomach capacity')
    for(let i=0;i<23;i++) {
      const mid=(lo+hi)*.5
      if(reservoirVolume(moved,index,mid)<ml) lo=mid
      else hi=mid
    }
    const level=(lo+hi)*.5
    pool.fill(bottom,level)
    const plane=ml>0 && ml<capacity ? crossSection(moved,index,level) : []
    const wet=loop.filter((_,j)=>moved[j].y<level-.002)
    const center=new Vector3()
    for(let i=0;i<loop.length;i++)center.add(moved[i])
    center.multiplyScalar(1/loop.length)
    return {level,distention,capacity,plane,wet,center,route}
  }
  let previous=-1,phase=-1,open=-1
  let value:ReturnType<typeof state>
  function fill(ml:number,time=0,gate=0) {
    if(previous!==ml || phase!==time || open!==gate || !value) {
      value=state(ml,time,gate)
      previous=ml
      phase=time
      open=gate
    }
    return value
  }
  return {fill,moved,index,offset,sample:pool.sample,outlet}
}
export type Storage=ReturnType<typeof storage>

// Close each short interval at its two rims before integrating its signed volume.
export function bowelVolume({positions,axis,groups,sweep}:Pick<Tract,'positions'|'axis'|'groups'|'sweep'>) {
  const order=groups[2],steps=order.length/(24*6)
  const cumulative=new Float64Array(steps+1)
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),q=new Vector3(),center=new Vector3()
  const face=(a:Vector3,b:Vector3,c:Vector3)=>a.dot(q.crossVectors(b,c))*1e6/6
  for(let i=0;i<order.length;i+=3) {
    const x=order[i],y=order[i+1],z=order[i+2]
    const u=axis.getW(x),v=axis.getW(y),w=axis.getW(z)
    const k=(steps/240)*(Math.min(u,v,w)-36)+1
    a.fromBufferAttribute(positions,x)
    b.fromBufferAttribute(positions,y)
    c.fromBufferAttribute(positions,z)
    let value=face(a,b,c)
    if(u===v) value+=face(center.fromBufferAttribute(axis,x),b,a)
    if(v===w) value+=face(center.fromBufferAttribute(axis,y),c,b)
    if(w===u) value+=face(center.fromBufferAttribute(axis,z),a,c)
    cumulative[k]+=value
  }
  for(let k=1;k<cumulative.length;k++){
    if(!(cumulative[k]>0)) throw Error('Invalid intestinal section '+k)
    cumulative[k]+=cumulative[k-1]
  }
  const capacity=cumulative[steps]
  const current=new Float64Array(steps+1)
  let pose=-1
  function curve(fill:number) {
    if(!sweep||!fill)return cumulative
    if(pose!==fill){
      sweep.measure(fill,current)
      pose=fill
    }
    return current
  }
  const volume=(fill:number)=>curve(fill)[steps]
  function distance(ml:number,fill=0) {
    const amounts=curve(fill)
    if(ml>=amounts[steps]) return 1
    if(ml<=0) return 0
    let a=0,b=steps
    while(b-a>1) {
      const i=(a+b)>>1
      if(amounts[i]>ml) b=i
      else a=i
    }
    return (a+(ml-amounts[a])/(amounts[b]-amounts[a]))/steps
  }
  return {capacity,distance,cumulative,volume}
}
