import { Vector3 } from 'three'
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js'
import type { Surface } from './collar.ts'

export type Join={axis:Vector3,width:number,length:number,ring:number[]}

export function socket(p:Vector3,q:Vector3,width:number){
  const axis=q.clone().sub(p)
  const length=axis.length()
  return {axis:axis.normalize(),width,length,ring:[]} as Join
}

export function branch(wall:Surface,phases:number[],p:Vector3,ports:Join[],at:number,sides:number,width:number,round=0){
  const {points,index}=wall
  const junction=new Map<Vector3,number>(),owner=new Map<Vector3,number>()
  function vertex(direction:Vector3,d:number){
    const v=p.clone().addScaledVector(direction,d)
    const id=points.push(v)-1
    junction.set(v,id)
    phases.push(at)
    return id
  }
  const adjust=ports.map(socket=>{
    const angle=ports.reduce((s,other)=>other===socket?s:Math.min(s,socket.axis.angleTo(other.axis)),Math.PI)
    return Math.min(Math.asin(socket.width/width),angle*.471)
  })
  const r=ports.reduce((d,e,i)=>Math.min(d,.47*e.length/Math.cos(adjust[i])),width)
  const radial=new Vector3(),u=new Vector3(),v=new Vector3()
  for(const [i,entry]of ports.entries()){
    const {axis,ring}=entry
    const phi=adjust[i]
    if(Math.abs(axis.x)<.8)u.set(1,0,0)
    else u.set(0,1,0)
    u.addScaledVector(axis,-u.dot(axis)).normalize()
    v.crossVectors(axis,u)
    for(let j=0;j<sides;j++){
      const a=j*2*Math.PI/sides
      radial.copy(axis).multiplyScalar(Math.cos(phi))
      radial.addScaledVector(u,Math.cos(a)*Math.sin(phi))
      radial.addScaledVector(v,Math.sin(a)*Math.sin(phi))
      const k=vertex(radial,r)
      ring.push(k)
      owner.set(points[k],i)
    }
  }
  const normal=p.clone().normalize()
  const supports=[normal,normal.clone().negate()]
  if(ports.length===2){
    const away=ports[0].axis.clone().add(ports[1].axis).normalize()
    supports.push(away,away.clone().negate())
  }
  for(const d of supports){
    if(ports.every((e,i)=>e.axis.dot(d)<Math.cos(adjust[i])-.12))vertex(d,r)
  }
  for(let i=0;i<round;i++){
    const y=2*(i+.5)/round-1,f=Math.sqrt(1-y*y),a=2.399963229728653*i
    radial.set(f*Math.sin(a),y,f*Math.cos(a))
    if(ports.every((e,j)=>e.axis.dot(radial)<Math.cos(adjust[j])-.035)&&
       supports.every(d=>d.dot(radial)<.989))vertex(radial,r)
  }
  for(const face of new ConvexHull().setFromPoints([...junction.keys()]).faces){
    const a=face.getEdge(0).head().point,b=face.getEdge(1).head().point,c=face.getEdge(2).head().point
    const group=owner.get(a)
    if(group!=null&&owner.get(b)===group&&owner.get(c)===group)continue
    index.push(junction.get(a)!,junction.get(b)!,junction.get(c)!)
  }
}

export function sleeve(wall:Surface,one:number[],two:number[]){
  const {points,index}=wall
  const n=one.length
  let cost=Infinity,current=0
  for(let k=0;k<n;k++){
    let sum=0
    for(let j=0;j<n;j++)sum+=points[one[j]].distanceToSquared(points[two[(n+k-j)%n]])
    if(sum<cost){cost=sum;current=k}
  }
  for(let i=0;i<n;i++){
    const a=one[i],b=one[(i+1)%n]
    const c=two[(2*n+current-i-1)%n],d=two[(2*n+current-i)%n]
    index.push(a,b,c,a,c,d)
  }
}
