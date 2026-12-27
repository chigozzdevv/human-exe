import { Matrix3,Quaternion,Vector3 } from 'three'
import type { Motion } from './format.ts'
import type { Station } from '../flow/walls.ts'

type Section={c:Vector3,t:Vector3,r:number,u:Vector3,v:Vector3}
const section=(c:Vector3,t:Vector3,r:number):Section=>({c,t,r,u:new Vector3(),v:new Vector3()})
const meanRadius=(a:number,b:number)=>(a+b)*.5

function path(shape:Motion,step:number,first:number,last:number){
  const nodes:Section[]=[]
  const {sections}=shape
  for(let i=first;i<=last;i++){
    const at=(374*step+i)*4
    const c=new Vector3().fromArray(sections,at).multiplyScalar(.00001)
    c.y+=1.024
    nodes.push(section(c,new Vector3(),sections[at+3]*.00001))
  }
  for(let j=0;j<nodes.length;j++) {
    const n=nodes[j]
    const left=nodes[j-1],right=nodes[j+1]
    if(left)n.t.subVectors(n.c,left.c).normalize()
    if(right)n.t.add(new Vector3().subVectors(right.c,n.c).normalize()).normalize()
  }
  return nodes
}

function refine(nodes:Section[]) {
  const halves:Section[]=[]
  for(let i=0;i<nodes.length;i++){
    const a=nodes[i],b=nodes[i+1]
    halves.push(a)
    if(!b)break
    const length=a.c.distanceTo(b.c)
    const t=new Vector3().subVectors(b.c,a.c).multiplyScalar(2).addScaledVector(a.t,length).addScaledVector(b.t,length)
    const c=a.c.clone().lerp(b.c,.5).addScaledVector(a.t,length*.09).addScaledVector(b.t,-length*.09)
    halves.push(section(c,t.normalize(),meanRadius(a.r,b.r)))
  }
  return halves
}

function normal(s:Section,v:Vector3){
  return s.u.copy(v).addScaledVector(s.t,-s.t.dot(v)).normalize()
}

function bendLimits(tube:Section[]) {
  const width=tube.map(s=>s.r)
  for(let j=1;j<tube.length;j++){
    const a=tube[j-1],b=tube[j]
    const limit=.78*a.c.distanceTo(b.c)/Math.max(1e-6,a.t.distanceTo(b.t))
    width[j]=Math.min(width[j],limit)
    width[j-1]=Math.min(width[j-1],limit)
  }
  for(let j=width.length-2;j>0;j--)width[j]=Math.min(width[j],width[j+1]*1.26)
  for(let j=1;j<tube.length;j++){
    const radius=Math.min(width[j],tube[j-1].r*1.26)
    if(radius<.0021)throw Error('Closed colon near section '+j)
    tube[j].r=radius
  }
}

function transport(nodes:Section[],start:number,end:number,reference?:Vector3,last?:number){
  const q=new Quaternion()
  for(let i=start+1;i<=end;i++){
    const a=nodes[i-1],b=nodes[i]
    q.setFromUnitVectors(a.t,b.t)
    b.u.copy(a.u).applyQuaternion(q).normalize()
  }
  let angle=0
  if(reference){
    const {u,t}=nodes[end]
    angle=Math.atan2(t.dot(u.clone().cross(reference)),u.dot(reference))
    if(last!==undefined)angle+=Math.round((last-angle)/(2*Math.PI))*2*Math.PI
  }
  for(let i=start;i<=end;i++){
    const {u,t,v}=nodes[i]
    if(reference)u.applyAxisAngle(t,angle*((i-start)/(end-start)))
    v.crossVectors(t,u)
  }
  return angle
}

export function frames(shape:Motion,site:Station,start:Vector3,finish:Vector3,lateral:Vector3){
  const phases:number[]=[]
  let rest:Section[]|undefined
  const rows:Section[][]=[]
  const rim=site.p.clone()
  for(let k=0;k<shape.steps;k++){
    const small=path(shape,k,0,240)
    const colon=path(shape,k,241,373)
    if(!k){
      const center=small[111]
      const axis=rim.sub(center.c).normalize()
      center.t.addScaledVector(axis,-center.t.dot(axis)).normalize()
    }else{
      for(const j of [0,111,240])small[j].t.copy(rest![4*j].t)
      colon[0].t.copy(rest![961].t)
    }
    const a=refine(small),b=refine(colon)
    bendLimits(b)

    normal(a[0],start.clone().sub(a[0].c))
    phases[0]=transport(a,0,222,rim,phases[0])
    phases[1]=transport(a,222,480,finish.clone().sub(a[480].c),phases[1])
    normal(b[0],lateral.clone().sub(b[0].c))
    transport(b,0,264)
    const fair=refine(a)
    for(let j=1;j<fair.length;j+=2) {
      const s=fair[j]
      normal(s,fair[j-1].u.clone().add(fair[j+1].u))
      s.v.crossVectors(s.t,s.u)
    }
    const combined=fair.concat(b)
    rest??=combined
    rows.push(combined)
  }
  return rows
}

function basis({u,v,t}:Section){
  return new Matrix3().set(u.x,v.x,t.x,u.y,v.y,t.y,u.z,v.z,t.z)
}

export function displacement(rows:Section[][]) {
  const count=rows[0].length
  const data=new Float32Array(rows.length*count*12)
  const initial=rows[0].map(s=>basis(s).invert())
  for(const [k,frame] of rows.entries()) for(const [i,s] of frame.entries()){
    const radius=s.r/rows[0][i].r
    const matrix=basis(s).multiply(initial[i]).multiplyScalar(radius).elements
    const j=(k*count+i)*12
    for(let m=0;m<3;m++){
      data[j+4*m]=matrix[3*m]
      data[j+4*m+1]=matrix[3*m+1]
      data[j+4*m+2]=matrix[3*m+2]
      data[j+4*m+3]=s.c.getComponent(m)
    }
  }
  return data
}

export function baseline(centers:Vector3[],lateral:Vector3){
  const nodes=centers.map((c,i)=>section(c,new Vector3().subVectors(centers[Math.min(i+1,centers.length-1)],centers[Math.max(i-1,0)]).normalize(),1))
  normal(nodes[0],lateral.clone().sub(nodes[0].c))
  transport(nodes,0,nodes.length-1)
  return nodes
}
