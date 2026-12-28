import { Ray,Triangle,Vector3,type BufferGeometry,type Mesh } from 'three'
import type { VascularModel } from '../flow/routes.ts'
import type { Terminal } from './bed.ts'

function seat(wall:BufferGeometry,first:number,count:number,center:Vector3,axis:Vector3){
  const points=wall.attributes.position,ix=wall.index!.array
  const faces:Triangle[]=[]
  const point=(i:number)=>new Vector3().fromBufferAttribute(points,i).multiplyScalar(1000)
  for(let i=0;i<ix.length;i+=3){
    if(ix[i]<first||ix[i]>=first+count)continue
    const tri=new Triangle(point(ix[i]),point(ix[i+1]),point(ix[i+2]))
    if(tri.closestPointToPoint(center,new Vector3()).distanceToSquared(center)<9)faces.push(tri)
  }
  const ray=new Ray(center),q=new Vector3()
  const u=new Vector3(1,0,0)
  if(Math.abs(axis.x)>.84)u.set(0,0,1)
  u.addScaledVector(axis,-axis.dot(u)).normalize()
  const v=axis.clone().cross(u)
  for(let k=0;k<4;k++){
    const delta=new Vector3()
    for(let i=0;i<12;i++){
      const angle=i*Math.PI/6
      ray.direction.copy(u).multiplyScalar(Math.cos(angle)).addScaledVector(v,Math.sin(angle))
      let span=Infinity
      for(const t of faces)if(ray.intersectTriangle(t.a,t.b,t.c,false,q))span=Math.min(span,q.distanceTo(center))
      if(!Number.isFinite(span))throw Error('Open vessel at a tissue inlet')
      delta.addScaledVector(ray.direction,span/12)
    }
    center.add(delta)
  }
  let depth=Infinity
  for(const t of faces)depth=Math.min(depth,t.closestPointToPoint(center,q).distanceTo(center))
  if(!(depth>0&&depth<Infinity))throw Error('Missing vessel wall at a tissue inlet')
  return depth*.91
}

export function terminals(network:VascularModel,id:string,vein:boolean,requested=1,reach=2.5){
  const tree=network.arbor
  const patch=tree?.byId.find(p=>p.record.vein===vein&&p.record.id===id)
  const wall=patch&&tree?.surfaces.get(patch.record)
  if(!tree||!patch||!wall)throw Error('Missing regional vessel '+id)
  const {record,link}=patch
  const order=tree.order[link.patch]
  const {position,currentPhase,currentAddress}=wall.attributes
  const sign=vein?-1:1
  const candidates=Array.from({length:record.count},(_,i)=>{
    const index=i+record.first
    return {index,p:new Vector3().fromBufferAttribute(position,index).multiplyScalar(1000),phase:currentPhase.getX(index)}
  }).sort((a,b)=>sign*(b.phase-a.phase)||a.index-b.index)
  const ends:typeof candidates=[]
  for(const c of candidates){
    if(ends.some(d=>d.p.distanceToSquared(c.p)<16))continue
    if(ends.length&&candidates.some(d=>sign*(d.phase-c.phase)>0&&d.p.distanceToSquared(c.p)<16))continue
    ends.push(c)
    if(ends.length===requested)break
  }
  if(ends.length!==requested)throw Error('Missing terminal on '+id)
  return ends.map(({index:last,phase,p:end}):Terminal=>{
    const center=new Vector3(),axis=new Vector3()
    let count=0,near=0
    for(const {p} of candidates){
      const d=p.distanceTo(end)
      if(d<=reach){center.add(p);count++}
      else if(d<Math.max(3.6,2.4*reach)){axis.add(p);near++}
    }
    if(!count||!near)throw Error('No direction for '+id)
    center.divideScalar(count)
    axis.divideScalar(near).sub(center).normalize().negate()
    const radius=seat(wall,record.first,record.count,center,axis)
    const [entry,exit,low,peak]=link.transit
    const t=Math.max(low,Math.min(peak,sign*(phase-(link.origin??0))))
    return {center,axis,radius,route:link.route,patch:link.patch,order,address:currentAddress.getX(last),phase,
      position:entry+(exit-entry)*t}
  })
}

export function abdominalWall(muscle:Mesh){
  const {position}=muscle.geometry.attributes,index=muscle.geometry.index!
  const grid=new Map<number,Triangle[]>()
  const bin=(v:number)=>Math.floor(v/5)
  const points=Array.from({length:position.count},(_,i)=>new Vector3().fromBufferAttribute(position,i).applyMatrix4(muscle.matrixWorld).multiplyScalar(1000))
  for(let i=0;i<index.count;i+=3){
    const a=points[index.getX(i)],b=points[index.getX(i+1)],c=points[index.getX(i+2)]
    if(Math.max(a.z,b.z,c.z)<=0)continue
    const triangle=new Triangle(a,b,c)
    for(let x=bin(Math.min(a.x,b.x,c.x));x<=bin(Math.max(a.x,b.x,c.x));x++){
      for(let y=bin(Math.min(a.y,b.y,c.y));y<=bin(Math.max(a.y,b.y,c.y));y++){
        const key=1024*y+x
        if(!grid.has(key))grid.set(key,[])
        grid.get(key)!.push(triangle)
      }
    }
  }
  const ray=new Ray(new Vector3(),new Vector3(0,0,1)),q=new Vector3()
  return (x:number,y:number)=>{
    let inner=Infinity,outer=-Infinity
    ray.origin.set(x,y,0)
    for(const {a,b,c} of grid.get(bin(x)+1024*bin(y))??[]){
      if(!ray.intersectTriangle(a,b,c,false,q))continue
      inner=Math.min(inner,q.z)
      outer=Math.max(outer,q.z)
    }
    return {inner,outer}
  }
}

export type AbdominalWall=ReturnType<typeof abdominalWall>
