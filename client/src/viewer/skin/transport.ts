import type { CatmullRomCurve3,Vector3 } from 'three'
import { exchangeBed,streamlines } from '../flow/capillaries.ts'
import { fraction,scatter } from '../flow/particles.ts'
import type { dermalLoop } from './plexus.ts'

export const rings=128
export const fork=(i:number)=>11+16*i
export const join=(i:number)=>118-15*i

type Network=ReturnType<typeof dermalLoop>
export function dermalTransport(network:Network) {
  const {feed,drain,bed,branches,coil}=network
  function section(path:CatmullRomCurve3,steps:number,sides:number,width:(t:number)=>number,tint:number,alpha:number){
    const nodes=Array.from({length:steps+1},(_,i)=>{
      const v=i===0?path.points[0]:i===steps?path.points.at(-1)!:path.getPointAt(i/steps)
      return {v,r:width(i/steps)}
    })
    return {path,nodes,steps,sides,width,tint,alpha}
  }
  const depot=branches.map(path=>section(path,140,12,t=>6.3+4.6*(2*t-1)**4,0xd16557,.65))
  const loops=bed.map(({path})=>section(path,168,10,t=>5.2+4.5*(2*t-1)**2,0xf38176,.57))
  const gland=coil.map(path=>section(path,108,10,t=>6.8+2.4*(t-.5)**2,0xf38176,.59))
  const supply=section(feed,rings,16,t=>38-16*t,0xc34642,.72)
  const vein=section(drain,rings,16,t=>25+13*t,0x754265,.68)
  for(const [i,channel] of gland.entries()){
    channel.nodes[0].v=supply.nodes[fork(i)].v
    channel.nodes[channel.steps].v=vein.nodes[join(i)].v
  }
  const paths=[...depot,...loops,...gland,supply,vein]
  const graph=exchangeBed(paths.map(item=>item.nodes))
  const routes=streamlines(graph).map(line=>{
    let offset=0
    const edges=line.channels.map(channel=>{
      const start=offset
      offset+=channel.nodes.length-1
      return {path:paths[channel.path],id:channel.path,start,stop:offset}
    })
    const main=edges.find(e=>e.path!==supply&&e.path!==vein)!
    const at=(t:number,p:Vector3)=>{
      const radius=line.sample(t,p)
      const edge=edges.find(e=>t*line.duration<=line.steps[e.stop])??edges.at(-1)!
      return {radius,channel:edge.id+2}
    }
    function entry(patch:boolean,seed:number) {
      const {nodes,path}=main.path
      const port=path.getPoint(patch?.5:.3+.36*seed)
      let nearest=1
      for(let i=2;i<nodes.length-1;i++)
        if(nodes[i].v.distanceToSquared(port)<nodes[nearest].v.distanceToSquared(port))nearest=i
      const phase=line.steps[main.start+nearest]/line.duration
      return {point:nodes[nearest].v,at:(t:number,p:Vector3)=>at(phase+(1-phase)*t,p)}
    }
    return {...line,main,at,entry}
  })
  const access=(patch:boolean,i:number)=>{
    const u=scatter(i)
    const path=patch?loops[Math.floor((.17+.66*u)*loops.length)]:depot[Math.floor(u*depot.length)]
    return routes.find(r=>r.main.path===path)!.entry(patch,scatter(i+231))
  }
  const volume=routes.reduce((sum,r)=>sum+r.duration*r.fraction,0)
  const traffic=routes.map(route=>({
    route,count:Math.max(1,Math.round(1920*route.fraction*route.duration/volume))
  }))
  function perfuse(time:number,p:Vector3,emit:(p:Vector3,r:number,channel:number,index:number,phase:number)=>void) {
    let i=0
    for(const {route,count} of traffic){
      const clock=time*.41*volume/route.duration
      for(let j=0;j<count;j++){
        const phase=fraction((j+.64*scatter(i))/count+clock)
        const {radius,channel}=route.at(phase,p)
        emit(p,radius,channel,i++,phase)
      }
    }
  }
  return {paths,graph,routes,access,perfuse}
}
