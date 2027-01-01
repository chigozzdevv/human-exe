import { MathUtils,Ray,Triangle,Vector3,type Mesh } from 'three'
import { bed,type Terminal } from '../arbor/bed.ts'
import { terminals,type AbdominalWall } from '../arbor/attachment.ts'
import type { VascularModel } from '../flow/routes.ts'
import type { Tract } from './fit.ts'
import type { Storage } from './storage.ts'

type Digestive=Pick<Tract,'positions'|'groups'>&{storage:Storage}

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

export function gastricBed(tract:Digestive,network:VascularModel,layer:AbdominalWall,wall:Mesh){
  const [artery]=terminals(network,'FJ3596',false),[vein]=terminals(network,'FJ3597',true)
  const [splenic]=terminals(network,'FJ3502',true)
  const anchor=lining(tract)
  const graph=bed(artery)
  const mid=artery.center.clone().lerp(vein.center,.5)
  const limit=(p:Vector3,r:number)=>{
    p.z=Math.min(p.z,layer(p.x,p.y).inner-1.2*r-.22)
  }
  const reach=24
  const row=(x:number,side:number,height:number)=>anchor(mid.x+reach+x,mid.y-4.5-.39*x+side,height)
  const columns=[0,1.75,3.88,5.51,7.83,10.36,12]
  const width=(i:number)=>2.4-.09*i+.19*Math.sin(1.7*i)*Math.sin(Math.PI*i/6)
  const depth=(i:number)=>.54-.045*i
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
      const r=root.radius*(1-t)+.36*t
      limit(base,r)
      put({base,move(fill,out){
        end.move(fill,out)
        out.sub(end.base).multiplyScalar(t*t*(3-2*t)).add(base)
        limit(out,r)
      }},r)
    }
    put(end,.36)
    for(let i=1;i<columns.length;i++)put(row(columns[i],sign*width(i),depth(i)),.36-i*.034)
    return route
  }
  const supply=feed(artery,1),drain=feed(vein,-1)
  const beds=[[0,0,-1.35],[0,1,.52],[1,1,2.14],[2,2,3.42],[3,2,4.77],
    [3,4,6.5],[4,5,8.42],[5,5,10.16],[6,6,12.77]]
  for(const [from,to,center]of beds){
    let previous=supply[9+from]
    for(let j=1;j<10;j++){
      const t=j/10,bend=Math.sin(Math.PI*t)
      const x=columns[from]*(1-t)+columns[to]*t
      const drift=.29*Math.sin(center*.91+7*t)+.18*Math.sin(center*.72-10*t)
      const y=width(from)*(1-t)-width(to)*t+.16*bend*Math.sin(center-4*t)
      const z=(depth(from)*(1-t)+depth(to)*t)*(1-bend)+.073*bend
      const v=row(x+(center-x+drift)*bend,y,z)
      const next=graph.add(v.base,.048+.072*(1-bend)+.009*Math.sin(center*1.21),v.move)
      graph.connect(previous,next)
      previous=next
    }
    graph.connect(previous,drain[9+to])
  }
  const turn=row(12,-1.86,.27),end=splenic.center
  const p=end.clone().addScaledVector(splenic.axis,5).add(new Vector3(0,-3.2,2))
  const first=turn.base.clone().add(new Vector3(3.2,-2.5,-1.2))
  let tip=drain.at(-1)!
  for(let j=1;j<=12;j++){
    const t=j/12,s=1-t
    const r=.16*(1-t)+splenic.radius*t
    const base=turn.base.clone().multiplyScalar(s**3).addScaledVector(first,3*s*s*t)
      .addScaledVector(p,3*s*t*t).addScaledVector(end,t**3)
    limit(base,r)
    const node=graph.add(base,r,(fill,out)=>{
      turn.move(fill,out)
      const tight=1-MathUtils.smoothstep(out.distanceTo(end),6.6,8.4)
      out.sub(turn.base)
      const bend=out.length()*Math.sin(Math.PI*t)
      out.multiplyScalar(s*s*(1+2*t)).add(base)
      out.x+=.245*bend*Math.min(1,4.4*s)
      out.y+=.3*bend*tight
      out.z+=.13*bend
      limit(out,r)
    })
    graph.connect(tip,node)
    tip=node
  }
  return graph.build(supply[0],[{node:drain[0],site:vein},{node:tip,site:splenic}],wall.material)
}
