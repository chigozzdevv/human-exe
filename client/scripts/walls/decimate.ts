import {Triangle,Vector3} from 'three'
import type {Patch} from './regions.ts'

export function topology({points,faces}:Patch) {
  const n=points.length
  const used=new Uint8Array(n)
  const edges=new Map<number,number>()
  for(let k=0;k<faces.length;k++){
    const a=faces[k],b=faces[k%3===2?k-2:k+1]
    const key=Math.min(a,b)*n+Math.max(a,b)
    edges.set(key,(edges.get(key)??0)+(a<b?1:65536))
    used[a]=1
  }
  const lock=new Uint8Array(n)
  let boundary=0,pinch=0,reverse=0
  for(const [edge,pair]of edges){
    if(pair===65537)continue
    lock[Math.floor(edge/n)]=lock[edge%n]=1
    const count=(pair>>16)+(pair&65535)
    if(count===1)boundary++
    else if(count===2)reverse++
    else pinch++
  }
  const chi=used.reduce((a,b)=>a+b,0)-edges.size+faces.length/3
  return {lock,chi,boundary,pinch,reverse}
}

type Features=ReturnType<typeof topology>

export function compatible(a:Features,b:Features){
  return a.chi===b.chi&&a.boundary===b.boundary&&a.pinch===b.pinch&&a.reverse===b.reverse
}

function quadric(mesh:Patch){
  const {points,faces}=mesh
  const matrix=new Float64Array(points.length*11)
  const u=new Vector3(),v=new Vector3()
  for(let j=0;j<faces.length;j+=3){
    const a=points[faces[j]],b=points[faces[j+1]],c=points[faces[j+2]]
    u.subVectors(b,a).cross(v.subVectors(c,a))
    const area=u.length()
    if(!area)continue
    const {x,y,z}=u.multiplyScalar(1/area)
    const d=-a.dot(u)
    for(let k=j;k<j+3;k++){
      const m=11*faces[k]
      matrix[m]+=area*x*x
      matrix[m+1]+=area*x*y
      matrix[m+2]+=area*x*z
      matrix[m+3]+=area*x*d
      matrix[m+4]+=area*y*y
      matrix[m+5]+=area*y*z
      matrix[m+6]+=area*y*d
      matrix[m+7]+=area*z*z
      matrix[m+8]+=area*z*d
      matrix[m+9]+=area*d*d
      matrix[m+10]+=area
    }
  }
  function error(a:number,{x,y,z}:Vector3){
    const m=11*a
    return Math.max(0,(
      x*x*matrix[m]+y*y*matrix[m+4]+z*z*matrix[m+7]+matrix[m+9]+
      2*(x*(matrix[m+1]*y+matrix[m+2]*z+matrix[m+3])+y*(matrix[m+5]*z+matrix[m+6])+z*matrix[m+8])
    )/(matrix[m+10]||1))
  }
  function add(a:number,b:number) {
    for(let i=0;i<11;i++)matrix[11*b+i]+=matrix[11*a+i]
  }
  return {error,add}
}

// The link condition prevents a narrow branch from collapsing onto its opposite wall.
export function decimate(mesh:Patch,features:Features,error:number,limit:number){
  const {points}=mesh
  const n=points.length
  const faces=Int32Array.from(mesh.faces)
  const fan=Array.from({length:n},()=>new Set<number>())
  const candidates:{a:number,b:number,cost:number}[]=[]
  const {lock}=features
  const penalize=quadric(mesh)
  const adjacent=new Set<number>()
  const shared=new Set<number>()
  const links=new Uint32Array(n)
  const angle=new Vector3(),area=new Vector3(),d=new Vector3()
  const face=new Triangle()
  const held=Array.from({length:n},(_,i)=>[i])
  const region:number[]=[]
  let sequence=0
  function safe(a:number,b:number) {
    const p=points[a],q=points[b]
    sequence++
    shared.clear()
    region.length=0
    for(const j of fan[b])for(let k=j;k<j+3;k++)links[faces[k]]=sequence
    let both=0
    for(const j of fan[a]){
      const m=faces[j]===a?0:faces[j+1]===a?1:2
      const u=faces[j+(m+1)%3],v=faces[j+(m+2)%3]
      if(u!==b&&links[u]===sequence)shared.add(u)
      if(v!==b&&links[v]===sequence)shared.add(v)
      if(u===b||v===b){both++;continue}
      if(fan[b].size===3&&links[u]===sequence&&links[v]===sequence)return false
      const x=points[u],y=points[v]
      d.subVectors(y,x)
      angle.subVectors(p,x).cross(d)
      area.subVectors(q,x).cross(d)
      const dot=area.dot(angle)
      if(dot<=0||dot*dot<.055*area.lengthSq()*angle.lengthSq())return false
      region.push(u,v)
    }
    if(both!==2||shared.size!==2||!region.length)return false
    for(const k of held[a]){
      const v=points[k]
      if(q.distanceToSquared(v)<limit*limit)continue
      let near=false
      for(let j=0;j<region.length;j+=2){
        face.a=q
        face.b=points[region[j]]
        face.c=points[region[j+1]]
        face.closestPointToPoint(v,d)
        if(d.distanceToSquared(v)<limit*limit){near=true;break}
      }
      if(!near)return false
    }
    return true
  }
  for(let j=0;j<faces.length;j++)fan[faces[j]].add(j-j%3)
  const touched=new Int32Array(n)
  let count=faces.length/3
  for(let pass=1;pass<=26&&count>12;pass++){
    candidates.length=0
    for(let a=0;a<n;a++){
      if(lock[a]||!fan[a].size)continue
      adjacent.clear()
      for(const j of fan[a])for(let k=j;k<j+3;k++)adjacent.add(faces[k])
      let next=-1,best=error**2
      for(const b of adjacent){
        if(b===a||lock[b])continue
        const cost=penalize.error(a,points[b])+.00042*points[a].distanceToSquared(points[b])
        if(cost<best){best=cost;next=b}
      }
      if(next>=0)candidates.push({a,b:next,cost:best})
    }
    candidates.sort((a,b)=>a.cost-b.cost)
    let reduced=false
    for(const {a,b} of candidates){
      if(count<=12)break
      if(touched[a]===pass||touched[b]===pass||!safe(a,b))continue
      touched[a]=touched[b]=pass
      reduced=true
      for(const j of fan[a]){
        if(fan[b].has(j)){
          for(let k=j;k<j+3;k++)fan[faces[k]].delete(j)
          faces[j]=-1
          count--
        }else{
          for(let k=j;k<j+3;k++)if(faces[k]===a)faces[k]=b
          fan[b].add(j)
        }
      }
      fan[a].clear()
      penalize.add(a,b)
      for(const i of held[a])held[b].push(i)
    }
    if(!reduced)break
  }
  const out:number[]=[]
  for(let j=0;j<faces.length;j+=3)if(faces[j]>=0)out.push(faces[j],faces[j+1],faces[j+2])
  return out
}
