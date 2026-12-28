import { Ray,Triangle,Vector3,type Mesh } from 'three'
import { bed,type Terminal } from '../arbor/bed.ts'
import type { VascularModel } from '../flow/routes.ts'
import type { Tract } from './fit.ts'
import type { Storage } from './storage.ts'

type Digestive=Pick<Tract,'positions'|'groups'>&{storage:Storage}

function terminal(network:VascularModel,id:string,vein:boolean):Terminal{
  const tree=network.arbor
  const patch=tree?.byId.find(p=>p.record.vein===vein&&p.record.id===id)
  const wall=patch&&tree?.surfaces.get(patch.record)
  if(!tree||!patch||!wall)throw Error('Missing gastroepiploic vessel '+id)
  const {record,link}=patch
  const order=tree.order[link.patch]
  const {position,currentPhase,currentAddress}=wall.attributes
  let last=record.first
  const sign=vein?-1:1
  for(let i=record.first;i<record.first+record.count;i++){
    if(sign*(currentPhase.getX(i)-currentPhase.getX(last))>0)last=i
  }
  const end=new Vector3().fromBufferAttribute(position,last).multiplyScalar(1000)
  const center=new Vector3(),axis=new Vector3(),p=new Vector3()
  let count=0,near=0
  for(let i=record.first;i<record.first+record.count;i++){
    p.fromBufferAttribute(position,i).multiplyScalar(1000)
    const d=p.distanceTo(end)
    if(d<=2.5){center.add(p);count++}
    else if(d<6){axis.add(p);near++}
  }
  if(!count||!near)throw Error('Gastric terminal has no local direction')
  center.divideScalar(count)
  axis.divideScalar(near).sub(center).normalize().negate()
  const [entry,exit,,peak]=link.transit
  return {center,axis,route:link.route,patch:link.patch,order,address:currentAddress.getX(last),phase:currentPhase.getX(last),
    position:entry+(exit-entry)*peak}
}

// Each anchor follows the same three outer-wall vertices throughout filling and contraction.
function lining(tract:Digestive){
  const {positions,groups,storage}=tract,faces=groups[5]
  const ray=new Ray(new Vector3(),new Vector3(0,0,-1))
  const tri=new Triangle(),q=new Vector3(),p=new Vector3()
  return (x:number,y:number,height:number)=>{
    ray.origin.set(x,y,300)
    const weight=new Vector3()
    let best=-Infinity,k=-1
    for(let i=0;i<faces.length;i+=3){
      tri.a.fromBufferAttribute(positions,faces[i]).multiplyScalar(1000)
      tri.b.fromBufferAttribute(positions,faces[i+1]).multiplyScalar(1000)
      tri.c.fromBufferAttribute(positions,faces[i+2]).multiplyScalar(1000)
      if(ray.intersectTriangle(tri.a,tri.b,tri.c,false,q)&&q.z>best){
        best=q.z
        k=i
        tri.getBarycoord(q,weight)
      }
    }
    if(k<0)throw Error('Missing gastric surface under branch')
    const base=new Vector3(x,y,best+height)
    const w=weight.toArray()
    function move(fill:number,out:Vector3){
      out.copy(base)
      if(fill>0)for(let i=0;i<3;i++)out.addScaledVector(p.fromBufferAttribute(storage.offset,faces[k+i]),1000*fill*w[i])
    }
    return {base,move}
  }
}

// Limit each moving bend to the inside of the abdominal wall in the atlas rest frame.
function clearance(muscle:Mesh,origin:Vector3){
  const {position}=muscle.geometry.attributes,index=muscle.geometry.index!
  const grid=new Map<number,Triangle[]>()
  const bin=(v:number)=>Math.floor(v/5)
  const points=Array.from({length:position.count},(_,i)=>new Vector3().fromBufferAttribute(position,i).applyMatrix4(muscle.matrixWorld).multiplyScalar(1000))
  for(let i=0;i<index.count;i+=3){
    const a=points[index.getX(i)],b=points[index.getX(i+1)],c=points[index.getX(i+2)]
    if(Math.abs(a.x-origin.x)>60||Math.abs(a.y-origin.y)>90||a.z<0)continue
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
  return (p:Vector3,r:number)=>{
    ray.origin.set(p.x,p.y,0)
    for(const {a,b,c} of grid.get(bin(p.x)+1024*bin(p.y))??[]){
      if(ray.intersectTriangle(a,b,c,false,q))p.z=Math.min(p.z,q.z-1.2*r-.22)
    }
  }
}

export function gastricBed(tract:Digestive,network:VascularModel,muscle:Mesh,wall:Mesh){
  const artery=terminal(network,'FJ3596',false),vein=terminal(network,'FJ3597',true)
  const splenic=terminal(network,'FJ3502',true)
  const anchor=lining(tract)
  const graph=bed(artery)
  const mid=artery.center.clone().lerp(vein.center,.5)
  const limit=clearance(muscle,mid)
  const reach=24
  const row=(x:number,side:number,height:number)=>anchor(mid.x+reach+x,mid.y-4.5-.39*x+side,height)
  const feed=(root:Terminal,sign:number)=>{
    const route:number[]=[]
    function put(v:ReturnType<typeof anchor>,r:number){
      const i=graph.add(v.base,r,v.move)
      if(route.length)graph.connect(route.at(-1)!,i)
      route.push(i)
    }
    const start=root.center,end=row(0,sign*2.4,.54)
    const first=start.clone().addScaledVector(root.axis,6.3)
    const last=end.base.clone().add(new Vector3(-4.6,1.2,4.1))
    for(let i=0;i<9;i++){
      const t=i/9,s=1-t
      const base=start.clone().multiplyScalar(s**3).addScaledVector(first,3*s*s*t)
        .addScaledVector(last,3*s*t*t).addScaledVector(end.base,t**3)
      const sweep=Math.sin(Math.PI*t)
      if(sign===1)base.x+=10.1*s*sweep
      base.y+=sign===1?5.4*s*sweep:-1.2*s*sweep
      base.z+=sweep*(sign===1?1.83+8.6*s**3:1.5+10.4*s**3)
      const r=.83-.47*t
      limit(base,r)
      put({base,move(fill,out){
        end.move(fill,out)
        out.sub(end.base).multiplyScalar(t*t*(3-2*t)).add(base)
        limit(out,r)
      }},r)
    }
    put(end,.36)
    for(let i=1;i<=6;i++)put(row(i*2,sign*(2.4-.09*i),.54-.045*i),.36-i*.034)
    return route
  }
  const supply=feed(artery,1),drain=feed(vein,-1)
  for(const i of [0,3,6])for(const side of [-1,0,1]){
    let previous=supply[9+i]
    const w=2.4-.09*i
    for(let j=1;j<10;j++){
      const t=j/10,bend=Math.sin(Math.PI*t)
      const offset=side*(1.26+.18*Math.cos(1.35*i+side))+.34*Math.sin(i*1.67+5*t+side*.6)
      const v=row(2*i+offset*bend,w*(1-2*t),(.54-.045*i)*(1-bend)+.073*bend)
      const next=graph.add(v.base,.048+.072*(1-bend)+.004*side,v.move)
      graph.connect(previous,next)
      previous=next
    }
    graph.connect(previous,drain[9+i])
  }
  const turn=row(12,-1.86,.27),end=splenic.center
  const p=end.clone().addScaledVector(splenic.axis,4.3).add(new Vector3(0,-3.2,2))
  const first=turn.base.clone().add(new Vector3(3.2,-2.5,-1.2))
  let tip=drain.at(-1)!
  for(let j=1;j<=12;j++){
    const t=j/12,s=1-t
    const r=.16+.52*t
    const base=turn.base.clone().multiplyScalar(s**3).addScaledVector(first,3*s*s*t)
      .addScaledVector(p,3*s*t*t).addScaledVector(end,t**3)
    limit(base,r)
    const node=graph.add(base,r,(fill,out)=>{
      turn.move(fill,out)
      out.sub(turn.base)
      const bend=out.length()*Math.sin(Math.PI*t)
      out.multiplyScalar(s*s*(1+2*t)).add(base)
      out.x+=.245*bend*Math.min(1,4.4*s)
      out.z+=.13*bend
      limit(out,r)
    })
    graph.connect(tip,node)
    tip=node
  }
  const vessels=graph.build(supply[0],[{node:drain[0],site:vein},{node:tip,site:splenic}],wall.material)
  vessels.lining.name=wall.name
  vessels.lining.matrixAutoUpdate=false
  vessels.lining.matrix.copy(wall.matrixWorld).invert()
  wall.add(vessels.lining)
  return vessels
}
