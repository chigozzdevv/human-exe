import { Box3, Triangle, Vector3 } from 'three'
import { MeshoptSimplifier } from 'meshoptimizer'
import { compatible,decimate,topology } from './decimate.ts'
import { surface } from '../alignment/surface.ts'
import { components,type Patch } from './regions.ts'

await MeshoptSimplifier.ready

const hash=(a:number,b:number)=>Math.min(a,b)*2**24+Math.max(a,b)
const delta=new Vector3(),tangent=new Vector3(),unit=new Vector3()

export function weld(source:Vector3[],index:ArrayLike<number>):Patch {
  const ids=new Map<string,number>(),seen=new Set<number>()
  const points:Vector3[]=[],faces:number[]=[]
  const find=(v:Vector3)=>{
    const key=v.toArray().map(x=>Math.round(x*1000)).join()
    let id=ids.get(key)
    if(id===undefined){
      id=points.push(v.clone())-1
      ids.set(key,id)
    }
    return id
  }
  const lookup=new Map<number,number>()
  const remap=(i:number)=>{
    let v=lookup.get(i)
    if(v===undefined){v=find(source[i]);lookup.set(i,v)}
    return v
  }
  for(let i=0;i<index.length;i+=3){
    const a=remap(index[i]),b=remap(index[i+1]),c=remap(index[i+2])
    if(a===b||b===c||a===c)continue
    const t=[a,b,c].sort((u,v)=>u-v)
    const key=(t[0]*131072+t[1])*131072+t[2]
    if(seen.has(key))continue
    seen.add(key)
    faces.push(a,b,c)
  }
  return {points,faces}
}

function frame({points,faces}:Patch) {
  const normals=points.map(()=>new Vector3())
  const t=new Triangle()
  const edges=new Map<number,{a:number,b:number,n:number}>()
  for(let i=0;i<faces.length;i+=3) {
    const a=faces[i],b=faces[i+1],c=faces[i+2]
    t.a=points[a];t.b=points[b];t.c=points[c]
    t.getNormal(unit)
    for(let j=0;j<3;j++) {
      const a=faces[i+j],b=faces[i+(j+1)%3],c=faces[i+(j+2)%3]
      const u=delta.subVectors(points[b],points[a])
      const v=tangent.subVectors(points[c],points[a])
      normals[a].addScaledVector(unit,u.angleTo(v))
      const key=hash(a,b)
      const link=edges.get(key)
      if(link)link.n++
      else edges.set(key,{a,b,n:1})
    }
  }
  for(const v of normals)v.normalize()
  return {normals,edges}
}

function divide(input:Patch,size:number,tolerance:number) {
  const {points}=input
  const {normals,edges}=frame(input)
  const split=new Map<number,number>()
  for(const [id,{a,b,n}] of edges){
    const u=points[a],v=points[b],p=normals[a],q=normals[b]
    const span=delta.subVectors(v,u).length()
    const bend=tangent.copy(q).multiplyScalar(delta.dot(q)).addScaledVector(p,-delta.dot(p)).multiplyScalar(.125)
    if(n!==2||p.dot(q)<-.7)bend.setScalar(0)
    bend.clampLength(0,Math.min(.55,span*.135))
    if(span<size&&bend.length()<tolerance)continue
    split.set(id,points.push(u.clone().lerp(v,.5).add(bend))-1)
  }
  return tessellate(input,split)
}

function tessellate(input:Patch,split:Map<number,number>){
  if(!split.size)return false
  const {points,faces}=input
  const next:number[]=[]
  const edge=(a:number,b:number)=>split.get(hash(a,b))
  function triangle(a:number,b:number,c:number) {
    const ab=edge(a,b),bc=edge(b,c),ca=edge(c,a)
    if(ab!==undefined&&bc!==undefined&&ca!==undefined){
      next.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca)
    }else if(bc!==undefined&&ab===undefined)triangle(b,c,a)
    else if(ca!==undefined&&bc===undefined)triangle(c,a,b)
    else if(ab!==undefined){
      if(bc===undefined)next.push(a,ab,c,ab,b,c)
      else {
        next.push(ab,b,bc)
        if(points[a].distanceToSquared(points[bc])<points[ab].distanceToSquared(points[c]))next.push(a,ab,bc,a,bc,c)
        else next.push(a,ab,c,ab,bc,c)
      }
    }else next.push(a,b,c)
  }
  for(let i=0;i<faces.length;i+=3)triangle(faces[i],faces[i+1],faces[i+2])
  input.faces=next
  return true
}

function fair(mesh:Patch) {
  const {points}=mesh
  const {edges}=frame(mesh)
  const adjacent=points.map(()=>[] as number[])
  const border=new Uint8Array(points.length)
  for(const {a,b,n} of edges.values()){
    adjacent[a].push(b)
    adjacent[b].push(a)
    if(n!==2){border[a]=1;border[b]=1}
  }
  const move=points.map(()=>new Vector3())
  for(const k of [.42,-.43,.37,-.34]){
    for(let i=0;i<points.length;i++){
      if(border[i])continue
      const center=move[i].setScalar(0)
      let total=0
      for(const j of adjacent[i]){
        const distance=points[i].distanceTo(points[j])
        const weight=1/Math.max(.02,distance)
        center.addScaledVector(points[j],weight)
        total+=weight
      }
      if(total>0)center.divideScalar(total).sub(points[i]).clampLength(0,.52).multiplyScalar(k)
    }
    for(let i=0;i<points.length;i++)points[i].add(move[i])
  }
}

export function refine(mesh:Patch) {
  if(mesh.faces.length<18)return mesh
  const size=new Box3().setFromPoints(mesh.points).getSize(new Vector3()).length()
  if(size<4)return mesh
  for(let pass=0;pass<4;pass++)if(!divide(mesh,5,.084))break
  fair(mesh)
  return mesh
}

export function reduce(mesh:Patch,coarse:boolean) {
  if(mesh.faces.length<42)return mesh
  const xyz=Float32Array.from(mesh.points.flatMap(p=>p.toArray()))
  const scale=Math.max(.1,MeshoptSimplifier.getScale(xyz,3))
  const faces=Uint32Array.from(mesh.faces)
  const error=coarse?.34:.112
  const max=coarse?.63:.235
  const q=new Vector3(),n=new Vector3()
  const previous=topology(mesh)
  function valid(candidate:Patch) {
    const {points:p,faces:f}=candidate
    if(components(p,f).length!==1||!compatible(previous,topology(candidate)))return false
    const tri:Triangle[]=[]
    for(let i=0;i<f.length;i+=3)tri.push(new Triangle(p[f[i]],p[f[i+1]],p[f[i+2]]))
    const shell=surface(tri)
    return mesh.points.every(v=>shell.nearest(v,q,n,max)<max)
  }
  if(!previous.boundary&&!previous.pinch&&!previous.reverse){
    const [smaller]=MeshoptSimplifier.simplify(faces,xyz,3,36,error/scale)
    const simplified=weld(mesh.points,smaller)
    if(valid(simplified))return simplified
  }
  for(const quality of [.55,.275,.125]){
    const reduced=decimate(mesh,previous,error*quality,max*.77)
    const candidate=weld(mesh.points,reduced)
    if(valid(candidate))return candidate
  }
  return mesh
}

// Split both incident faces together so the fit preserves every open rim.
export function refineContacts(input:Patch,near:(face:Triangle)=>boolean,limit:number){
  const {points}=input
  for(let pass=0;pass<6;pass++){
    const {faces}=input
    const counts=new Map<number,number>(),chosen=new Map<number,[number,number]>()
    function record(a:number,b:number,relevant:boolean){
      const edge=hash(a,b)
      counts.set(edge,(counts.get(edge)??0)+(a<b?1:65536))
      if(relevant&&points[a].distanceToSquared(points[b])>=limit**2&&!chosen.has(edge))chosen.set(edge,[a,b])
    }
    const t=new Triangle()
    for(let i=0;i<faces.length;i+=3){
      const a=faces[i],b=faces[i+1],c=faces[i+2]
      t.set(points[a],points[b],points[c])
      const long=Math.max(t.a.distanceToSquared(t.b),t.b.distanceToSquared(t.c),t.c.distanceToSquared(t.a))>limit**2
      const relevant=long&&near(t)
      record(a,b,relevant)
      record(b,c,relevant)
      record(c,a,relevant)
    }
    const split=new Map<number,number>()
    for(const [id,[a,b]]of chosen){
      if(counts.get(id)===65537)split.set(id,points.push(points[a].clone().lerp(points[b],.5))-1)
    }
    if(!tessellate(input,split))break
  }
}
