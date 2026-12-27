import type { Vector3 } from 'three'
import { perfusion } from './pressure.ts'

export type Station={v:Vector3,r:number,clearance?:number}
export type Channel={
  nodes:Station[],lengths:number[],volume:number[],resistance:number,
  start:number,end:number,flow:number,path:number,
}

function channel(path:number,nodes:Station[],start:number,end:number):Channel {
  const lengths=[0],volume=[0]
  let resistance=0
  for(let j=1;j<nodes.length;j++){
    const a=nodes[j-1],b=nodes[j]
    const d=a.v.distanceTo(b.v),r=a.r,s=b.r
    if(!(r>0&&s>0&&d>0))throw Error('Degenerate cortical vessel')
    const section=(r*r+r*s+s*s)/3
    lengths.push(lengths[j-1]+d)
    volume.push(volume[j-1]+Math.PI*section*d)
    resistance+=d*section/(r*s)**3
  }
  return {nodes,lengths,volume,resistance,start,end,flow:0,path}
}

export function exchangeBed(paths:Station[][]){
  const nodes:Station[]=[]
  const ports=new Map<Vector3,number>()
  for(const path of paths)for(const node of [path[0],path.at(-1)!]){
    if(!ports.has(node.v))ports.set(node.v,nodes.push(node)-1)
  }
  const channels:Channel[]=[]
  for(const [i,path]of paths.entries()){
    let from=0
    for(let j=1;j<path.length;j++){
      const end=ports.get(path[j].v)
      if(end===undefined)continue
      channels.push(channel(i,path.slice(from,j+1),ports.get(path[from].v)!,end))
      from=j
    }
  }
  const pressure=new Float64Array(nodes.length)
  const edges=channels.map(({start:a,end:b,resistance:length})=>({a,b,length,flow:0}))
  perfusion(edges,pressure,0,1)
  const degree=nodes.map(()=>[] as Channel[])
  for(const [i,c] of channels.entries()){
    const edge=edges[i]
    c.flow=edge.a===c.start?edge.flow:-edge.flow
    degree[c.start].push(c)
    degree[c.end].push(c)
  }
  return {nodes,degree,channels,pressure}
}

export function sectionAt(nodes:Station[],steps:number[],distance:number,point:Vector3){
  let i=0,j=steps.length-1
  while(j-i>1){
    const k=(i+j)>>1
    if(steps[k]<distance)i=k
    else j=k
  }
  const t=(distance-steps[i])/(steps[j]-steps[i])
  point.lerpVectors(nodes[i].v,nodes[j].v,t)
  return nodes[i].r+(nodes[j].r-nodes[i].r)*t
}

function streamline(channels:Channel[],fraction:number){
  const steps=[0],route:Station[]=[]
  for(const c of channels){
    const forward=c.flow>0
    if(!route.length)route.push(forward?c.nodes[0]:c.nodes.at(-1)!)
    for(let j=1;j<c.nodes.length;j++){
      const i=forward?j:c.nodes.length-j
      const length=c.lengths[i]-c.lengths[i-1]
      const area=(c.volume[i]-c.volume[i-1])/length
      // Compress the visible speed range while retaining the direction and relative share at each fork.
      const ratio=area/(Math.PI*49**2*Math.abs(c.flow))
      const time=length*(.016+.17*Math.min(1.7,ratio**.81))
      route.push(c.nodes[forward?i:i-1])
      steps.push(steps.at(-1)!+time)
    }
  }
  const duration=steps.at(-1)!
  const sample=(t:number,p:Vector3)=>sectionAt(route,steps,duration*t,p)
  return {channels,fraction,duration,route,steps,sample}
}

// Resolve parallel branches by their channel identity, including those with identical endpoints.
export function streamlines(graph:ReturnType<typeof exchangeBed>){
  const {degree,channels}=graph
  const residual=new Map(channels.map(edge=>[edge,Math.abs(edge.flow)]))
  const lines=[]
  for(let k=0;k<channels.length;k++){
    const edges:Channel[]=[]
    let node=0,amount=1
    while(node!==1){
      let best=0,next:Channel|undefined
      for(const edge of degree[node]){
        const share=residual.get(edge)!
        if(share>best&&(edge.flow>0?edge.start:edge.end)===node){
          next=edge
          best=share
        }
      }
      if(!next||best<1e-8)break
      node=next.flow>0?next.end:next.start
      edges.push(next)
      amount=Math.min(amount,best)
    }
    if(node!==1)break
    lines.push(streamline(edges,amount))
    for(const edge of edges)residual.set(edge,residual.get(edge)!-amount)
  }
  if(Math.max(...residual.values())>1e-7)throw Error('Incomplete exchange paths')
  return lines
}
