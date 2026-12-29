import { Vector3, type Mesh } from 'three'
import { positions } from '../vascular/source.ts'

export type Patch={points:Vector3[],faces:number[]}

export function patches(mesh:Mesh) {
  return components(positions(mesh),mesh.geometry.index!.array)
}

export function components(points:Vector3[],faces:Iterable<number>&ArrayLike<number>){
  const next=new Int32Array(points.length).fill(-1)
  const root=(i:number):number=>next[i]<0?i:next[i]=root(next[i])
  const link=(a:number,b:number)=>{
    a=root(a)
    b=root(b)
    if(a===b)return
    if(next[a]>next[b])[a,b]=[b,a]
    next[a]+=next[b]
    next[b]=a
  }
  const duplicate=new Map<string,number>()
  for(const [i,p] of points.entries()) {
    const key=p.toArray().map(v=>Math.round(v*1000)).join()
    const j=duplicate.get(key)
    if(j===undefined)duplicate.set(key,i)
    else link(i,j)
  }
  for(let i=0;i<faces.length;i+=3) {
    link(faces[i],faces[i+1])
    link(faces[i],faces[i+2])
  }
  const groups=new Map<number,number[]>()
  for(const i of faces) {
    const id=root(i)
    const list=groups.get(id)??[]
    list.push(i)
    groups.set(id,list)
  }
  return [...groups.values()]
}

function labels(count:number,index:ArrayLike<number>) {
  const adjacency=Array.from({length:count},()=>[] as [number,number][])
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2]
    adjacency[a].push([b,c])
    adjacency[b].push([c,a])
    adjacency[c].push([a,b])
  }
  let ids=adjacency.map(edges=>edges.length)
  const mix=(a:number,b:number)=>Math.imul(a^b,16777619)>>>0
  for(let k=0;k<10;k++){
    ids=adjacency.map((edges,i)=>edges.map(([a,b])=>mix(ids[a],ids[b])).sort((a,b)=>a-b).reduce(mix,ids[i]))
  }
  return ids
}

// The fitted references share the source faces but assign different indices to their vertices.
export function pairs(base:Mesh,other:Mesh) {
  const label=(m:Mesh)=>labels(m.geometry.attributes.position.count,m.geometry.index!.array)
  return correspondence(label(base),label(other))
}

export function patchPairs(base:Patch,other:Patch) {
  return correspondence(labels(base.points.length,base.faces),labels(other.points.length,other.faces))
}

function correspondence(a:number[],b:number[]){
  if(a.length!==b.length)throw Error('Incompatible reference surfaces')
  const ids=new Map<number,number>()
  for(const [i,value] of a.entries())ids.set(value,ids.has(value)?-1:i)
  return b.map(value=>ids.get(value)??-1)
}
