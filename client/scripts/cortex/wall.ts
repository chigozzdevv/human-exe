import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
import { exchangeBed,type Channel,type Station } from '../../src/viewer/flow/capillaries.ts'
import { refine } from '../subdivide.ts'
import { junction } from '../vascular/junction.ts'

const sides=12
type Rim={ring:number[],skip:number}

export function capillaryWall(paths:Station[][],capillary:Set<Station>){
  const {nodes,channels,pressure,degree}=exchangeBed(paths)
  const vertices:Vector3[]=[],faces:number[]=[],signal:number[]=[]
  const forks=nodes.map(()=>new Map<Channel,Rim>())
  function vertex(p:Vector3,potential:number,opacity:number){
    signal.push(potential,opacity)
    return vertices.push(p)-1
  }
  function ring(p:Vector3,dir:Vector3,r:number,potential:number,opacity:number,axis?:Vector3){
    const u=axis??(Math.abs(dir.y)<.8?new Vector3(0,1,0):new Vector3(0,0,1))
    const v=dir.clone().cross(u).normalize()
    u.crossVectors(v,dir)
    return Array.from({length:sides},(_,i)=>{
      const angle=Math.PI*2*i/sides
      return vertex(p.clone().addScaledVector(u,r*Math.cos(angle)).addScaledVector(v,r*Math.sin(angle)),potential,opacity)
    })
  }
  const terminal:number[][]=[]
  for(const [i,node] of nodes.entries()){
    if(i<2){
      const edge=degree[i][0],dir=new Vector3(1,0,0)
      const rim=ring(node.v,dir,node.r,pressure[i],0)
      terminal.push(rim)
      forks[i].set(edge,{ring:rim,skip:0})
      continue
    }
    const sphere=node.r*1.36
    const points=new Map<Vector3,number>(),open=new Map<number,Channel>()
    const arms=degree[i].map(c=>{
      const list=c.start===i?c.nodes:[...c.nodes].reverse()
      const skip=list.findIndex(k=>k.v.distanceTo(node.v)>sphere*1.08)
      if(skip<1)throw Error('Overlapping cortical junctions')
      const dir=list[skip].v.clone().sub(node.v).normalize()
      return {c,dir,skip,r:list[skip].r}
    })
    const limit=arms.map(({dir,skip,c,r})=>{
      const separation=Math.min(...arms.map(a=>a.dir===dir?Math.PI:a.dir.angleTo(dir)))
      const radius=Math.min(node.r*.99,node.r*.42+r*.58)
      const angle=Math.min(Math.asin(radius/sphere),separation*.453)
      const v=node.v.clone().addScaledVector(dir,sphere*Math.cos(angle))
      const rim=ring(v,dir,sphere*Math.sin(angle),pressure[i],c.path?1:0)
      for(const slot of rim){
        points.set(vertices[slot],slot)
        open.set(slot,c)
      }
      forks[i].set(c,{ring:c.start===i?rim:rim.reverse(),skip:skip-1})
      return Math.cos(angle)
    })
    for(const {dir}of arms){
      const back=dir.clone().negate()
      if(arms.some((a,j)=>a.dir.dot(back)>limit[j]-.08))continue
      const v=node.v.clone().addScaledVector(back,sphere)
      points.set(v,vertex(v,pressure[i],0))
    }
    junction(points,open,faces)
  }
  for(const c of channels){
    const first=forks[c.start].get(c)!,last=forks[c.end].get(c)!
    const lo=first.skip,hi=c.nodes.length-1-last.skip
    if(hi<=lo)throw Error('Short cortical channel')
    let previous=first.ring
    for(let j=lo+1;j<=hi;j++){
      const axis=vertices[previous[0]].clone().sub(vertices[previous[sides/2]]).normalize()
      let next:number[]
      if(j===hi){
        next=last.ring
        let best=0
        for(let k=1;k<sides;k++){
          if(axis.dot(vertices[next[k]])>axis.dot(vertices[next[best]]))best=k
        }
        if(best)next=next.slice(best).concat(next.slice(0,best))
      }else{
        const node=c.nodes[j],{v,r}=node
        const dir=c.nodes[j+1].v.clone().sub(v).normalize()
        dir.add(v.clone().sub(c.nodes[j-1].v).normalize()).normalize()
        if(capillary.has(node))dir.set(1,0,0)
        const t=c.lengths[j]/c.lengths.at(-1)!
        next=ring(v,dir,r,pressure[c.start]*(1-t)+pressure[c.end]*t,c.path?1:0,axis)
      }
      for(let k=0;k<sides;k++){
        const h=(k+1)%sides
        faces.push(previous[k],previous[h],next[h],previous[k],next[h],next[k])
      }
      previous=next
    }
  }
  const rims=new Set(terminal.flat())
  const smooth=vertices.map(({x},i)=>rims.has(i)?0:Math.max(0,Math.min(1,(Math.abs(x-1070)-188)/69)))
  const indices=refine(vertices,faces,{
    amount:i=>smooth[i],
    insert(i,j){
      smooth.push((smooth[i]+smooth[j])*.5)
      for(let k=0;k<2;k++)signal.push((signal[2*i+k]+signal[2*j+k])*.5)
    },
  })
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(vertices.flatMap(v=>v.toArray()),3))
  geometry.setAttribute('territory',new Float32BufferAttribute(signal,2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return {geometry,inlet:terminal}
}
