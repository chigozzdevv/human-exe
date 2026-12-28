import { IcosahedronGeometry, Vector3 } from 'three'
import { perfusion,type Segment } from '../flow/pressure.ts'
import { scatter } from '../flow/particles.ts'

export const radius=121
const port=142

export function contour(p:Vector3) {
  const r=p.length()||1
  const x=p.x/r,y=p.y/r,z=p.z/r
  return radius+6.3*Math.sin(3.7*x+4.3*y+1.9*z)+4.1*Math.cos(4.6*z+1.3*x-2.4*y)
    -12*y*y+7*z*z+3.15*Math.cos(x*11+y*8)*Math.cos(y*6.2-7*z)
}

function web(detail:number){
  const mesh=new IcosahedronGeometry(1,detail)
  const pos=mesh.attributes.position
  const centers:Vector3[]=[],adjacent:number[][]=[]
  const sides=new Map<string,number>()
  const key=(v:Vector3)=>v.toArray().map(x=>Math.round(x*1e5)).join('/')
  for(let i=0;i<pos.count;i+=3) {
    const points=[0,1,2].map(j=>new Vector3().fromBufferAttribute(pos,i+j))
    const center=points.reduce((sum,v)=>sum.add(v),new Vector3()).setLength(radius)
    center.x+=2.76*(scatter(i)-.5)
    center.y+=2.91*(scatter(i+1)-.5)
    center.z+=2.89*(scatter(i+2)-.5)
    center.setLength(contour(center))
    const index=centers.push(center)-1
    adjacent.push([])
    for(let j=0;j<3;j++) {
      const k=[key(points[j]),key(points[(j+1)%3])].sort().join(' ')
      const before=sides.get(k)
      if(before==null)sides.set(k,index)
      else{adjacent[index].push(before);adjacent[before].push(index);sides.delete(k)}
    }
  }
  mesh.dispose()
  if(sides.size||adjacent.some(n=>n.length!==3))throw Error('Broken alveolar surface')

  // Leave a patent opening on the duct side of the air sac.
  const cut=new Set<number>()
  for(const [i,p] of centers.entries())if(p.z<0&&Math.hypot(p.x,p.y)<57)cut.add(i)
  for(const j of cut)for(const k of adjacent[j])if(adjacent[k].filter(i=>!cut.has(i)).length<2)cut.add(k)
  const joints:Vector3[]=[],indices=new Map<number,number>()
  for(const [i,p]of centers.entries())if(!cut.has(i))indices.set(i,joints.push(p)-1)
  const neighbors=Array.from(indices.keys(),i=>adjacent[i].filter(j=>!cut.has(j)).map(j=>indices.get(j)!))
  const proposal=joints.map(p=>p.clone())
  const q=new Vector3()
  for(let step=0;step<11;step++){
    for(const [i,p]of joints.entries()){
      const target=proposal[i].copy(p)
      for(const next of neighbors[i]){
        const d=q.subVectors(joints[next],p).length()
        target.addScaledVector(q,.102*(d-13)/d)
      }
      if(target.z<0&&Math.hypot(target.x,target.y)<56)target.copy(p)
      target.setLength(contour(target))
    }
    for(let i=0;i<joints.length;i++)joints[i].copy(proposal[i])
  }
  return {joints,neighbors}
}

export function capillaries(detail=5) {
  const {joints,neighbors}=web(detail)
  const edges:Segment[]=[]
  function link(a:number,b:number) {
    const length=joints[a].distanceTo(joints[b])
    edges.push({a,b,length,flow:0})
  }
  for(const [j,around]of neighbors.entries())for(const k of around)if(k>j)link(j,k)
  function face(sign:number){
    const lead=new Vector3(sign*port,0,0)
    return joints.reduce((best,p,i)=>p.distanceToSquared(lead)<joints[best].distanceToSquared(lead)?i:best,0)
  }
  const arterial=face(-1),venous=face(1)
  const inlet=joints.push(new Vector3(-port,0,0))-1,outlet=joints.push(new Vector3(port,0,0))-1
  link(inlet,arterial)
  link(venous,outlet)
  const pressure=Float64Array.from(joints,p=>(1-p.x/port)/2)
  const choose=perfusion(edges,pressure,inlet,outlet)
  const branches=joints.map(()=>new Map<number,Segment>())
  for(const edge of edges)branches[edge.a].set(edge.b,edge)
  const volume=edges.reduce((sum,edge)=>sum+edge.length,0)
  function route(seed:number) {
    const ids=[inlet]
    const cumulative=[0],time=[0]
    while(ids.at(-1)!==outlet) {
      const a=ids.at(-1)!,b=choose(a,scatter(seed*97+ids.length))
      ids.push(b)
      const segment=branches[a].get(b)!
      cumulative.push(cumulative.at(-1)!+segment.length)
      time.push(time.at(-1)!+segment.length/(volume*segment.flow))
      if(ids.length>joints.length) throw Error('Invalid pulmonary gradient')
    }
    const length=cumulative.at(-1)!
    const duration=time.at(-1)!
    function locate(steps:number[],s:number,p:Vector3) {
      let i=0,j=ids.length-1
      while(i+1<j) {
        const m=(i+j)>>1
        if(steps[m]>s) j=m
        else i=m
      }
      const u=(s-steps[i])/(steps[j]-steps[i])
      p.lerpVectors(joints[ids[i]],joints[ids[j]],u)
      return i+u
    }
    function point(t:number,p:Vector3){
      locate(cumulative,t*length,p)
      return p
    }
    function advect(t:number,p:Vector3,direction:Vector3) {
      const at=locate(time,t*duration,p)
      const i=Math.min(ids.length-2,Math.floor(at))
      direction.subVectors(joints[ids[i+1]],joints[ids[i]]).normalize()
      return (1-pressure[ids[i]])+(at-i)*(pressure[ids[i]]-pressure[ids[i+1]])
    }
    return {ids,length,duration,point,advect,time}
  }
  const front=joints.reduce((i,v,j)=>v.z>joints[i].z?j:i,0)
  return {joints,edges,pressure,inlet,outlet,route,front,volume}
}
