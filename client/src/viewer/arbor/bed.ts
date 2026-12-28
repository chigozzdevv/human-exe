import { BufferAttribute,DynamicDrawUsage,Float32BufferAttribute,Mesh,Quaternion,Uint8BufferAttribute,Vector3,type Material } from 'three'
import { geometry,type Surface } from '../flow/collar.ts'
import { branch,sleeve,socket,type Join } from '../flow/fork.ts'
import { fraction,seed } from '../flow/particles.ts'
import { perfusion } from '../flow/pressure.ts'

export type Terminal={center:Vector3,axis:Vector3,phase:number,address:number,route:number,order:number,position:number,patch:number}
export type Station={p:Vector3,r:number,move:(fill:number,out:Vector3)=>void}
export type Segment={a:number,b:number,radius:number,length:number,flow:number}

export const bedPackets=96

export function bed(supply:Terminal){
  const nodes:Station[]=[],edges:Segment[]=[]
  function add(p:Vector3,r:number,move:Station['move']){
    return nodes.push({p,r,move})-1
  }
  function connect(a:number,b:number){
    const start=nodes[a],end=nodes[b]
    const length=start.p.distanceTo(end.p)
    edges.push({a,b,length,flow:0,radius:Math.min(start.r,end.r)})
  }
  function build(inlet:number,returns:{node:number,site:Terminal}[],material:Material|Material[]){
    const pressure=Float64Array.from(nodes,(_,i)=>1-i/nodes.length)
    const outlets=returns.map(r=>r.node)
    const choose=perfusion(edges,pressure,inlet,outlets)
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
    for(const tip of [inlet,...outlets]){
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
    for(const i of order){
      for(const e of edges)if(e.a===i&&e.flow>0){
        const step=e.radius**2*e.length/volume/e.flow
        cumulative[e.b]=Math.max(cumulative[e.b],cumulative[i]+step)
      }
    }
    const owner:Terminal[]=[]
    for(const {node,site} of returns)owner[node]=site
    for(const i of order.reverse()){
      if(owner[i])continue
      const next=edges.filter(e=>e.a===i).sort((a,b)=>b.flow-a.flow)[0]
      if(!next||!owner[next.b])throw Error('Vessel has no drainage')
      owner[i]=pressure[i]>.5?supply:owner[next.b]
    }
    for(const [j,i]of weights.entries()){
      const source=owner[i]
      address.setXY(j,source.address,source.route)
      regions.setXY(j,source.order,source.order)
      phase.setX(j,supply.phase+cumulative[i])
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
    let previous=0,version=-1
    function update(fill:number,revision:number){
      if(fill===previous&&(!fill||revision===version))return
      previous=fill
      version=revision
      for(const [i,node] of nodes.entries())node.move(fill,current[i])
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
    const arrivals=new Uint32Array(nodes.length)
    const paths=Array.from({length:bedPackets},()=>{
      const path:number[]=[],times=[0]
      for(let i=inlet;!outlets.includes(i);){
        const b=choose(i,seed(i+arrivals[i]++))
        const k=edges.findIndex(e=>e.a===i&&e.b===b)
        const edge=edges[k]
        path.push(k)
        times.push(times.at(-1)!+edge.length*edge.radius**2/(volume*edge.flow))
        i=b
      }
      return {path,times,total:times.at(-1)!}
    })
    function sample(id:number,turns:number,q:Vector3){
      const {path,times,total}=paths[id]
      const time=fraction(seed(id)+turns/total)*total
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
    return {mesh,lining,nodes,edges,pressure,current,paths,supply,returns,inlet,terminal,update,sample}
  }
  return {add,connect,build}
}

export type Bed=ReturnType<ReturnType<typeof bed>['build']>
