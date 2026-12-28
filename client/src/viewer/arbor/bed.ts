import { BufferAttribute,DynamicDrawUsage,Float32BufferAttribute,Mesh,Quaternion,Uint8BufferAttribute,Vector3,type Material } from 'three'
import { geometry,type Surface } from '../flow/collar.ts'
import { branch,sleeve,socket,type Join } from '../flow/fork.ts'
import { fraction,seed } from '../flow/particles.ts'
import { perfusion } from '../flow/pressure.ts'
import type { Inflow } from '../flow/palette.ts'

export type Terminal={center:Vector3,axis:Vector3,radius:number,phase:number,address:number,route:number,order:number,position:number,patch:number}
export type Station={p:Vector3,r:number,move?:(fill:number,out:Vector3)=>void}
export type Segment={a:number,b:number,radius:number,length:number,flow:number}

export const bedPackets=96
export const packetLimit=bedPackets*8

type Port={node:number,site:Terminal}
type Mixture={primary:Terminal,feeds:Inflow[]}

// A slow collateral needs few parcels per second but can still hold a substantial blood volume.
function distribute(edges:Segment[],outgoing:number[][],inlets:number[],outlets:number[],volume:number){
  const paths:{entry:number,path:number[],times:number[],total:number,share:number,count:number}[]=[]
  function follow(entry:number,node:number,path:number[],times:number[],flow:number){
    const total=times.at(-1)!
    if(outlets.includes(node)){
      if(paths.length>=bedPackets)throw Error('Insufficient samples for all terminal branches')
      paths.push({entry,path,times,total,share:flow*total,count:1})
      return
    }
    const links=outgoing[node]
    const sum=links.reduce((s,i)=>s+edges[i].flow,0)
    if(!sum)throw Error('Vessel ends before venous return')
    for(const i of links){
      const e=edges[i]
      const dt=e.length*e.radius**2/(volume*e.flow)
      follow(entry,e.b,[...path,i],[...times,total+dt],flow*e.flow/sum)
    }
  }
  for(const [i,node]of inlets.entries()){
    const flow=outgoing[node].reduce((s,k)=>s+edges[k].flow,0)
    follow(i,node,[],[0],flow)
  }
  for(let j=paths.length;j<bedPackets;j++){
    const next=paths.reduce((a,b)=>a.share/a.count>b.share/b.count?a:b)
    next.count++
  }
  return paths.flatMap(({count,share,...route})=>Array.from({length:count},(_,i)=>({
    ...route,offset:(i+seed(route.path[0]+route.path.at(-1)!))/count,weight:share*bedPackets/count,
  })))
}

function combine(edges:Segment[],order:number[],feeds:Port[]){
  const mixture:Mixture[]=[]
  const incoming=order.map(()=>[] as Segment[])
  for(const edge of edges)if(edge.flow>0)incoming[edge.b].push(edge)
  for(const {node,site}of feeds){
    mixture[node]={primary:site,feeds:[{route:site.route,position:site.position,share:1}]}
  }
  for(const node of order){
    if(mixture[node])continue
    const inputs=incoming[node]
    if(!inputs.length)throw Error('Unperfused junction')
    const first=mixture[inputs[0].a]
    if(inputs.every(e=>mixture[e.a]===first)){
      mixture[node]=first
      continue
    }
    const total=inputs.reduce((sum,e)=>sum+e.flow,0)
    const parts:Inflow[]=[]
    for(const {a,flow} of inputs)for(const {route,position,share}of mixture[a].feeds){
      const weight=share*flow/total
      const prior=parts.find(p=>p.route===route&&p.position===position)
      if(prior)prior.share+=weight
      else parts.push({route,position,share:weight})
    }
    const largest=parts.reduce((x,y)=>x.share>=y.share?x:y)
    const primary=feeds.find(f=>f.site.route===largest.route&&f.site.position===largest.position)!.site
    mixture[node]={primary,feeds:parts}
  }
  return mixture
}

export function bed(supply:Terminal){
  const nodes:Station[]=[],edges:Segment[]=[]
  function add(p:Vector3,r:number,move?:Station['move']){
    return nodes.push({p,r,move})-1
  }
  function connect(a:number,b:number){
    const start=nodes[a],end=nodes[b]
    const length=start.p.distanceTo(end.p)
    edges.push({a,b,length,flow:0,radius:Math.min(start.r,end.r)})
  }
  function build(inlet:number,returns:Port[],material:Material|Material[],additional:Port[]=[]){
    const pressure=Float64Array.from(nodes,(_,i)=>1-i/nodes.length)
    const feeds=[{node:inlet,site:supply},...additional]
    const inlets=feeds.map(f=>f.node)
    const outlets=returns.map(r=>r.node)
    perfusion(edges,pressure,inlets,outlets)
    const ports=nodes.map(()=>[] as Join[])
    const links=edges.map(({a,b,radius})=>{
      const x=socket(nodes[a].p,nodes[b].p,radius)
      const y=socket(nodes[b].p,nodes[a].p,radius)
      ports[a].push(x)
      ports[b].push(y)
      return {x,y,start:new Vector3(),end:new Vector3()}
    })
    const wall:Surface={points:[],index:[]}
    const weights:number[]=[],sides=10
    const radial=new Vector3(),tangent=new Vector3()
    for(const [i,{p,r}] of nodes.entries()){
      const arms=ports[i]
      if(arms.length>2){
        branch(wall,weights,p,arms,i,sides,r,8)
        continue
      }
      const axis=arms[0].axis.clone()
      if(arms.length===2)axis.sub(arms[1].axis).normalize()
      radial.set(0,0,1)
      if(Math.abs(axis.z)>.92)radial.set(0,1,0)
      radial.addScaledVector(axis,-axis.dot(radial)).normalize()
      tangent.crossVectors(axis,radial)
      for(let j=0;j<sides;j++){
        const a=j*Math.PI*2/sides
        const v=p.clone().addScaledVector(radial,r*Math.cos(a)).addScaledVector(tangent,r*Math.sin(a))
        arms[0].ring.push(wall.points.push(v)-1)
        weights.push(i)
      }
      if(arms.length===2)arms[1].ring=arms[0].ring.slice().reverse()
    }
    for(const {x,y}of links)sleeve(wall,x.ring,y.ring)
    const offsets=weights.map((i,j)=>wall.points[j].clone().sub(nodes[i].p))
    const current=nodes.map(n=>n.p.clone())
    const neighbors=nodes.map(()=>[] as number[])
    for(const {a,b} of edges){neighbors[a].push(b);neighbors[b].push(a)}
    const other=new Vector3()
    function direction(i:number,v:Vector3){
      const [next,prev]=neighbors[i]
      v.subVectors(current[next],current[i]).normalize()
      if(neighbors[i].length===2)v.sub(other.subVectors(current[prev],current[i]).normalize()).normalize()
      return v
    }
    const axis=nodes.map((_,i)=>direction(i,new Vector3()))
    const rotation=nodes.map(()=>new Quaternion())
    const change=new Quaternion(),spin=new Vector3(),arm=new Vector3(),target=new Vector3()
    const lead=new Map<number,number>()
    for(const tip of [...inlets,...outlets]){
      const chain=[tip]
      let parent=neighbors[tip][0]
      while(neighbors[parent].length===2){
        const next=neighbors[parent].find(k=>k!==chain.at(-1))!
        chain.push(parent)
        parent=next
      }
      for(const i of chain.reverse()){
        lead.set(i,parent)
        parent=i
      }
    }
    // Fit each junction to all of its moving branches so the inlet cannot twist the smaller outlets shut.
    function turn(i:number,q:Quaternion){
      const arms=ports[i]
      if(arms.length<3)return q.setFromUnitVectors(axis[i],direction(i,target))
      q.identity()
      for(let step=0;step<12;step++){
        spin.setScalar(0)
        for(const [j,socket]of arms.entries()){
          arm.copy(socket.axis).applyQuaternion(q)
          target.subVectors(current[neighbors[i][j]],current[i]).normalize()
          spin.add(arm.cross(target))
        }
        const size=spin.length()
        if(size<1e-7)break
        q.premultiply(change.setFromAxisAngle(spin.divideScalar(size),size/arms.length))
      }
      return q
    }
    for(const v of wall.points)v.multiplyScalar(.001)
    const g=geometry(wall)
    for(const name of ['position','normal']){
      const attribute=g.getAttribute(name)
      if(attribute instanceof BufferAttribute)attribute.setUsage(DynamicDrawUsage)
    }
    const address=new Float32BufferAttribute(new Float32Array(weights.length*2),2)
    const regions=new Float32BufferAttribute(new Float32Array(weights.length*2),2)
    const phase=new Float32BufferAttribute(new Float32Array(weights.length),1)
    const cumulative=new Float64Array(nodes.length)
    let volume=0
    for(const e of edges)volume+=e.radius**2*e.length
    const order=Array.from(nodes.keys()).sort((a,b)=>pressure[b]-pressure[a])
    const blend=combine(edges,order,feeds)
    const outgoing=nodes.map(()=>[] as number[])
    for(const [k,e]of edges.entries())if(e.flow>0)outgoing[e.a].push(k)
    for(const i of order){
      for(const k of outgoing[i]){
        const e=edges[k]
        const step=e.radius**2*e.length/volume/e.flow
        cumulative[e.b]=Math.max(cumulative[e.b],cumulative[i]+step)
      }
    }
    const owner:Terminal[]=[]
    for(const {node,site} of returns)owner[node]=site
    for(const i of order.reverse()){
      if(owner[i])continue
      const next=outgoing[i].map(k=>edges[k]).sort((a,b)=>b.flow-a.flow)[0]
      if(!next||!owner[next.b])throw Error('Vessel has no drainage')
      owner[i]=pressure[i]>.5?blend[i].primary:owner[next.b]
    }
    for(const [j,i]of weights.entries()){
      const source=owner[i]
      address.setXY(j,source.address,source.route)
      regions.setXY(j,source.order,source.order)
      phase.setX(j,blend[i].primary.phase+cumulative[i])
    }
    g.setAttribute('currentAddress',address)
    g.setAttribute('supply',new Uint8BufferAttribute(weights.map(i=>Number(pressure[i]>.5)),1))
    g.setAttribute('currentPhase',phase)
    g.setAttribute('tributaries',regions)
    const mesh=new Mesh(g,material),lining=new Mesh(g,material)
    lining.frustumCulled=mesh.frustumCulled=false
    const p=new Vector3()
    function center(port:Join,out:Vector3){
      out.setScalar(0)
      for(const k of port.ring)out.add(p.fromBufferAttribute(g.attributes.position,k))
      out.multiplyScalar(1000/port.ring.length)
    }
    function openings(){
      for(const {x,y,start,end}of links){
        center(x,start)
        center(y,end)
      }
    }
    openings()
    const dynamic=nodes.some(n=>n.move)
    let previous=0,version=-1
    function update(fill:number,revision:number){
      if(!dynamic||fill===previous&&(!fill||revision===version))return
      previous=fill
      version=revision
      for(const [i,node] of nodes.entries())node.move?.(fill,current[i])
      for(const [i,q]of rotation.entries())if(!lead.has(i))turn(i,q)
      for(const [i,previous]of lead){
        const q=rotation[i].copy(rotation[previous])
        arm.copy(axis[i]).applyQuaternion(q)
        q.premultiply(change.setFromUnitVectors(arm,direction(i,target)))
      }
      const pos=g.attributes.position
      for(const [j,i]of weights.entries()){
        p.copy(offsets[j]).applyQuaternion(rotation[i]).add(current[i]).multiplyScalar(.001)
        pos.setXYZ(j,p.x,p.y,p.z)
      }
      pos.needsUpdate=true
      g.computeVertexNormals()
      openings()
    }
    const paths=distribute(edges,outgoing,inlets,outlets,volume)
    function sample(id:number,turns:number,q:Vector3){
      const {path,times,total,offset}=paths[id]
      const time=fraction(offset+turns/total)*total
      let i=0
      while(i<path.length-1&&times[i+1]<time)i++
      const {a,b,radius}=edges[path[i]]
      const {start,end}=links[path[i]]
      const t=(time-times[i])/(times[i+1]-times[i])
      const first=ports[a].length>2?current[a].distanceTo(start):0
      const last=ports[b].length>2?current[b].distanceTo(end):0
      const span=start.distanceTo(end)
      const d=t*(first+span+last)
      if(d<first)q.lerpVectors(current[a],start,d/first)
      else if(d>first+span)q.lerpVectors(end,current[b],(d-first-span)/last)
      else q.lerpVectors(start,end,(d-first)/span)
      q.multiplyScalar(.001)
      const source=t<.5?owner[a]:owner[b]
      return {radius:radius*.001,source}
    }
    const terminal=(vertex:number)=>owner[weights[vertex]]
    const junction=(vertex:number)=>blend[weights[vertex]]
    return {mesh,lining,nodes,edges,pressure,current,paths,supply,feeds,returns,inlet,terminal,update,sample,junction,blend}
  }
  return {add,connect,build}
}

export type Bed=ReturnType<ReturnType<typeof bed>['build']>
