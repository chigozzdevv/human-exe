import { CatmullRomCurve3, Vector3 } from 'three'
import type { Canal, Level } from './canal.ts'
import type { Scaffold } from './scaffold.ts'
import type { Corridor } from './space.ts'

import type { Cable, Nerve } from '../../src/simulation/nerves.ts'

export type { Nerve }
const decimals=(x:number)=>Math.round(x*1000)/1000

export function network(canal:Canal,levels:Record<Level,number>,source:Scaffold,room:Corridor){
  const nodes=new Map<number,Vector3>()
  const tracks:Cable[]=[]
  function anchor(id:number,target:Vector3,radius=1.7) {
    if(nodes.has(id))return nodes.get(id)!
    const p=room.lodge(target,radius)
    nodes.set(id,p)
    return p
  }
  const terminals=new Map<number,Vector3>()
  function dock(id:number,start:Vector3,end:Vector3,radius:number) {
    if(nodes.has(id)||room.blocked(start)||room.gap(start,radius)<radius)throw Error('Obstructed terminal '+id)
    nodes.set(id,start.clone())
    terminals.set(id,end.clone())
  }
  function cable(kind:Nerve,side:number,ids:number[],radius:number,points:Vector3[],fit:number|null=.16){
    const from=ids[0],to=ids.at(-1)!
    const a=nodes.get(from),b=nodes.get(to)
    if(!a||!b||a===b)throw Error('Invalid '+kind+' connection '+from+'–'+to)
    const trace=ids.some(j=>j<0)||fit===null?undefined:source.trace(ids)
    const route=new CatmullRomCurve3([a,...points,b])
    const steps=Math.max(2,Math.ceil(route.getLength()/3.32))
    const path=route.getSpacedPoints(steps)
    if(trace&&trace.residual.length>2&&fit!=null&&fit>0){
      const {residual}=trace
      for(let j=1,i=1;j<steps;j++){
        const t=j/steps
        while(i+1<residual.length&&residual[i].t<t)i++
        const l=residual[i-1],h=residual[i]
        const v=l.delta.clone().lerp(h.delta,(t-l.t)/(h.t-l.t))
        path[j].addScaledVector(v,Math.min(fit,3/Math.max(.1,v.length())))
      }
    }
    path[0]=a
    path[steps]=b
    const result=room.refine(path,radius,kind+' '+from+'–'+to)
    if(result.points.length<2)throw Error('Coincident nerve landmarks '+ids)
    const terminal=terminals.get(to)
    if(terminal){
      result.points.push(terminal)
      result.width.push(radius*.48)
      nodes.set(to,terminal)
    }
    const samples=result.points.flatMap((v,j)=>[v.x,v.y,v.z,result.width[j]].map(decimals))
    tracks.push({kind,side,from,to,source:trace?.elements??[],path:samples})
  }
  function root(level:Level,side:number,ids:number[],kind:Nerve){
    const y=levels[level],cervical=level[0]==='C'||level==='T1'
    const [gate,...distal]=canal.foramen(level,side)
    const offset=cervical?0:['L2','L3','L4','L5','S1','S2','S3'].indexOf(level)
    const points:Vector3[]=[]
    const n=Math.ceil((y-gate.y)/3)
    for(let i=1;i<n;i++) {
      const p=canal.center(y+(gate.y-y)*i/n)
      p.x=side*(.91+.84*(offset%3))*Math.min(1,i*.52)
      p.z+=1.19*(1-Math.floor(offset/3))*Math.min(1,i*.44)
      points.push(p)
    }
    anchor(ids[0],canal.center(y))
    anchor(ids.at(-1)!,distal.pop()!,1.84)
    cable(kind,side,ids,cervical?.83:.61,[...points,...distal],0)
  }
  return {canal,anchor,dock,cable,root,tracks,nodes,room}
}
export type Network=ReturnType<typeof network>
