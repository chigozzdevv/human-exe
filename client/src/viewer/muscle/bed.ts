import { CatmullRomCurve3, CurvePath, Vector3 } from 'three'
import { perfusion } from '../flow/pressure.ts'
import { scatter } from '../flow/particles.ts'

export const vesselRadius=13
export const inlet=new Vector3(0,512,44)
export const outlet=new Vector3(0,-512,44)
const columns=13,depth=3

function layout(){
  const nodes=[inlet,outlet]
  const vertex=(p:Vector3)=>nodes.push(p)-1
  function line(a:number,b:number,radius:number,mid:Vector3[]=[],capillary=false){
    const path=new CatmullRomCurve3([nodes[a],...mid,nodes[b]])
    path.arcLengthDivisions=mid.length?240:8
    const length=path.getLength()
    return {a,b,length,radius,flow:0,path,capillary}
  }
  const links:ReturnType<typeof line>[]=[]
  function stem(incoming:boolean){
    const sign=incoming?1:-1
    const rim=incoming?0:1
    const join=(a:number,b:number,r:number)=>links.push(incoming?line(a,b,r):line(b,a,rim===a?r:r*1.05))
    const row=Array.from({length:columns},(_,i)=>{
      const x=i-(columns-1)/2
      const y=sign*(319+14*Math.sin(x*.74+sign))
      const z=44+4*Math.sin(x*.95)
      return vertex(new Vector3(x*59,y,z))
    })
    const half=(columns-1)/2
    join(rim,row[half],vesselRadius)
    for(const direction of [-1,1])for(let d=1;d<=half;d++){
      const index=half+direction*d
      join(row[index-direction],row[index],5.34*Math.cbrt(half+1-d))
    }
    return row.map((top,i)=>{
      const x=nodes[top].x
      const y=sign*(243+18*scatter(13*i+sign))
      const knee=vertex(new Vector3(x,y,nodes[top].z))
      join(top,knee,5.3)
      let prev=knee
      return Array.from({length:depth},(_,j)=>{
        const id=vertex(new Vector3(x,y+3*Math.sin(i+4*j+sign),-54*j))
        join(prev,id,3.77*Math.cbrt(depth-j))
        prev=id
        return id
      })
    })
  }
  const arterioles=stem(true),venules=stem(false)
  const channels=arterioles.flatMap((row,i)=>row.map((a,j)=>{
    const b=venules[i][j],k=depth*i+j
    const start=nodes[a],end=nodes[b]
    const points=Array.from({length:26},(_,index)=>{
      const t=(index+1)/27
      const p=start.clone().lerp(end,t)
      const f=Math.min(1,Math.min(t,1-t)*6)
      p.x+=f*(.94*Math.sin(.047*p.y+4*k)+.35*Math.sin(.114*p.y+.1*k))
      p.z+=f*(1.82*Math.sin(.032*p.y+k*1.73)+.68*Math.sin(.092*p.y+.35*k))
      return p
    })
    const v=line(a,b,3.32+.45*scatter(k+41),points,true)
    links.push(v)
    return v
  }))
  const pressure=new Float64Array(nodes.length)
  const edges=links.map(({a,b})=>a*nodes.length+b)
  perfusion(links,pressure,0,1)
  if(links.some(({a,b,flow},i)=>edges[i]!==a*nodes.length+b||!(flow>0)))throw Error('Reversed muscle vessel')
  const upstream=new Map(links.filter(e=>!e.capillary).map(e=>[e.b,e]))
  const downstream=new Map(links.filter(e=>!e.capillary).map(e=>[e.a,e]))
  const routes=channels.map(bed=>{
    const branches=[bed]
    for(let i=bed.a;i!==0;){
      const branch=upstream.get(i)!
      branches.unshift(branch)
      i=branch.a
    }
    for(let i=bed.b;i!==1;){
      const branch=downstream.get(i)!
      branches.push(branch)
      i=branch.b
    }
    const path=new CurvePath<Vector3>()
    let duration=0
    const steps=branches.map((b,i)=>{
      path.add(b.path)
      const time=b.length*b.radius**2/b.flow
      const start=duration
      duration+=time
      const left=Math.min(b.radius,branches[i-1]?.radius??b.radius)
      const right=Math.min(b.radius,branches[i+1]?.radius??b.radius)
      return {b,start,time,left,right}
    })
    function sample(t:number,p:Vector3,tangent:Vector3){
      const at=t*duration
      const {b,start,time,left,right}=steps.find(k=>k.start+k.time>=at)??steps.at(-1)!
      const u=Math.max(0,Math.min(1,(at-start)/time))
      b.path.getPointAt(u,p)
      b.path.getTangentAt(u,tangent)
      const neck=u<.5?left:right
      const x=Math.min(1,Math.min(u,1-u)*b.length/(1.37*b.radius))
      return neck+(b.radius-neck)*x*x*(3-2*x)
    }
    return {path,r:bed.radius,bed,branches,fraction:bed.flow,duration,sample}
  })
  const core=channels[depth*(columns-1)/2]
  const dwell=routes.reduce((n,v)=>n+v.duration*v.fraction,0)
  if(Math.abs(routes.reduce((s,v)=>s+v.fraction,0)-1)>1e-7)throw Error('Unbalanced muscle perfusion')
  return {nodes,links,pressure,channels,routes,core,dwell}
}

export type Bed=ReturnType<typeof layout>
let cached:Bed|undefined
export function circulation(){
  return cached??=layout()
}
export function capillaryBed(){
  return circulation().routes
}
