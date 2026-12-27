import { CubicBezierCurve3, Vector3, type Mesh } from 'three'

export type Pattern={branches:number[][],roots:number[],tips:number[]}
export type Joint={
  p:Vector3,prev:number,count:number,radius:number,duration:number,elapsed:number,children:number[]
}

export function inlet(side:number,venous:boolean){
  const p=venous?new Vector3(13.6*side,54,-18.5):new Vector3(54*side,7,14)
  const axis=venous?new Vector3(-.54*side,.73,-.41):new Vector3(side,.16,-.053)
  return {p:p.multiplyScalar(.001),axis:axis.normalize(),time:venous?.72:.04}
}

export function feeder(side:number,venous:boolean,start:Vector3,tangent:Vector3){
  const {p,axis}=inlet(side,venous)
  const advance=p.clone().sub(start)
  const span=advance.length()
  advance.normalize()
  const normal=advance.clone().addScaledVector(tangent,-advance.dot(tangent))
  if(normal.length()<.12)normal.set(0,0,-1).addScaledVector(tangent,tangent.z)
  normal.normalize().lerp(advance,.21).normalize()
  const u=start.clone().addScaledVector(normal,span*.31)
  const v=p.clone().addScaledVector(axis,-span*.28)
  return new CubicBezierCurve3(start,u,v,p)
}

function knots(cortex:Mesh,layout:Pattern,venous:boolean,side:number){
  const size=layout.tips.length
  const positions=cortex.geometry.attributes.position
  const nodes:Joint[]=layout.branches.map(([prev,vertex,x,y,z])=>{
    const p=new Vector3().fromBufferAttribute(positions,vertex).applyMatrix4(cortex.matrixWorld)
    p.x+=x*1e-6
    p.y+=y*1e-6
    p.z+=z*1e-6
    return {p,prev,count:0,radius:0,duration:0,elapsed:0,children:[]}
  })
  nodes[0].p.copy(inlet(side,venous).p)
  for(const i of layout.tips)nodes[i].count++
  for(let i=nodes.length-1;i>=0;i--){
    const v=nodes[i]
    if(!v.count||v.prev>=i||v.children.length>2)throw Error('Invalid perfusion tree')
    v.radius=(venous?.0008:.00072)*Math.cbrt(v.count/size)
    if(v.prev<0)continue
    nodes[v.prev].count+=v.count
    nodes[v.prev].children.push(i)
  }
  return {nodes,tips:layout.tips,roots:layout.roots,size,venous}
}

type Tree=ReturnType<typeof knots>

export function direction(a:Vector3,b:Vector3,c:Vector3){
  const incoming=b.clone().sub(a).normalize()
  const outgoing=c.clone().sub(b).normalize()
  return incoming.add(outgoing).normalize()
}

export function course(a:Vector3,b:Vector3,start:Vector3,end:Vector3){
  const reach=a.distanceTo(b)*.31
  return new CubicBezierCurve3(a,a.clone().addScaledVector(start,reach),b.clone().addScaledVector(end,-reach),b)
}

function trace(branch:Tree,other:Tree,side:number,feed?:CubicBezierCurve3){
  const {nodes,tips,venous,size}=branch
  const mates=new Map(tips.map((id,k)=>[id,other.nodes[other.tips[k]].p]))
  const axes=nodes.map(({p,prev,children},i)=>{
    if(i===0)return inlet(side,venous).axis
    if(children.length===2)return
    const q=children.length?nodes[children[0]].p:mates.get(i)!
    return direction(nodes[prev].p,p,q)
  })
  const curves=nodes.map(({p,prev},i)=>{
    if(i===0)return feed??new CubicBezierCurve3(p,p,p,p)
    const a=nodes[prev]
    const axis=p.clone().sub(a.p).normalize()
    return course(a.p,p,axes[prev]??axis,axes[i]??axis)
  })
  for(const [i,v] of nodes.entries()){
    const length=curves[i].getLengths(i===0?16:4).at(-1)!
    v.duration=length*Math.PI*v.radius*v.radius/(v.count/size)
    v.elapsed=v.duration+(v.prev<0?0:nodes[v.prev].elapsed)
  }
  return {...branch,curves,axes,port:curves[0].v0}
}

export function treePair(cortex:Mesh,layout:{supply:Pattern,drain:Pattern},side:number,feeds?:CubicBezierCurve3[]){
  const artery=knots(cortex,layout.supply,false,side),vein=knots(cortex,layout.drain,true,side)
  const supply=trace(artery,vein,side,feeds?.[0]),drain=trace(vein,artery,side,feeds?.[1])
  const links=supply.tips.map((i,k)=>{
    const j=drain.tips[k]
    const a=supply.nodes[i],b=drain.nodes[j]
    const path=course(a.p,b.p,supply.axes[i]!,drain.axes[j]!.clone().negate())
    const length=path.getLengths(4).at(-1)!
    const radius=(a.radius+b.radius)*.5
    return {a,b,i,j,path,radius,duration:length*Math.PI*radius*radius*supply.size}
  })
  return {supply,drain,links}
}
