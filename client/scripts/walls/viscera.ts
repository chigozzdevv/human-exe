import { Vector3 } from 'three'
import { surface } from '../alignment/surface.ts'
import { facets } from './restore.ts'
import type { Patch } from './regions.ts'

type Solid=(p:Vector3)=>boolean
type Wall=ReturnType<typeof surface>
const axes:Vector3[]=[]
for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)for(let z=-2;z<=2;z++)
  if(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))===2)axes.push(new Vector3(x,y,z).normalize())

function kernel(points:Vector3[],axis:Vector3,width:number){
  const rows=new Map<number,Float64Array>()
  const q=new Vector3()
  return (i:number)=>{
    const old=rows.get(i)
    if(old)return old
    const values=Float64Array.from(points,p=>{
      const z=q.subVectors(p,points[i]).dot(axis)
      const r=Math.sqrt(Math.max(0,q.lengthSq()-.93*z*z))/(3.4*width)
      return r>=1?0:(1-r)**4*(1+4*r)
    })
    rows.set(i,values)
    return values
  }
}

function height(points:Vector3[],axis:Vector3,blocked:Solid) {
  const p=new Vector3()
  function leave(i:number,h:number){
    while(h<=55&&blocked(p.copy(points[i]).addScaledVector(axis,h)))h+=.45
    return h
  }
  const low=Float64Array.from(points,(_,i)=>leave(i,0))
  const extent=Math.max(...low)
  return {axis,low,extent,leave}
}

type Trial=ReturnType<typeof height>

function fit(points:Vector3[],proposal:Trial,walls:Wall[],width:number) {
  const {axis,low,leave}=proposal
  const n=points.length
  const max=new Float64Array(n).fill(Infinity),move=new Float64Array(n)
  const col=kernel(points,axis,width)
  for(let round=0;round<220;round++){
    let worst=.025,at=-1,delta=0
    for(let i=0;i<n;i++){
      const d=move[i]
      if(d>.001&&max[i]===Infinity){
        let limit=58
        for(const w of walls)limit=w.distance(points[i],axis,limit)
        max[i]=Math.max(0,limit-.25)
      }
      if(d>0&&d>=low[i]-.025){
        const bound=leave(i,d)
        if(bound>d)low[i]=bound
      }
      if(low[i]>max[i]+.02)return
      const error=Math.max(low[i],Math.min(max[i],d))-d
      if(Math.abs(error)>worst){worst=Math.abs(error);at=i;delta=error}
    }
    if(at===-1)return move
    const weights=col(at)
    for(let j=0;j<n;j++)move[j]+=weights[j]*delta
  }
}

function contacts(part:Patch){
  const before=facets(part)
  const old=surface(before)
  const fixed=new Set<number>()
  for(const [i,f]of before.entries())if(old.intersects(f))fixed.add(i)
  return (next:Patch,walls:Wall[])=>{
    const after=facets(next),tree=surface(after)
    return after.some((f,i)=>!fixed.has(i)&&tree.intersects(f)||walls.some(w=>w.intersects(f)&&!w.intersects(before[i])))
  }
}

export function displace(part:Patch,blocked:Solid,walls:Wall[],preferred?:Vector3){
  const {points,faces}=part
  if(!points.some(blocked))return 0
  const hits=contacts(part)
  const proposals=(preferred?[preferred,...axes]:axes).map(axis=>height(points,axis,blocked))
  const score=(trial:Trial,extent=trial.extent)=>extent*(preferred?1+.56*(1-trial.axis.dot(preferred)):1)
  proposals.sort((a,b)=>score(a)-score(b))
  const test=points.map(()=>new Vector3())
  let best=Infinity,answer:Vector3[]|undefined
  for(const trial of proposals){
    const {extent,axis}=trial
    if(score(trial)>=best)break
    if(extent>55)continue
    for(const scale of [1,1.6,.64]){
      const shift=fit(points,{...trial,low:trial.low.slice()},walls,scale*Math.max(12,1.25*extent))
      if(!shift)continue
      const peak=Math.max(...shift)
      const loss=score(trial,peak)+.16*Math.sqrt(shift.reduce((d,v)=>d+v*v,0)/points.length)
      if(loss>=best)continue
      for(let i=0;i<points.length;i++)test[i].copy(points[i]).addScaledVector(axis,shift[i])
      if(test.some(blocked)||hits({points:test,faces},walls))continue
      answer=test.map(p=>p.clone())
      best=loss
      break
    }
  }
  if(!answer)return -1
  const reach=Math.max(...points.map((p,i)=>p.distanceTo(answer![i])))
  for(let i=0;i<points.length;i++)points[i].copy(answer[i])
  return reach
}
