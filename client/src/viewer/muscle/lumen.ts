import { Vector3 } from 'three'
import { cuff,geometry,type Surface } from '../flow/collar.ts'
import { branch,sleeve,socket,type Join } from '../flow/fork.ts'
import { circulation,vesselRadius } from './bed.ts'

function build(compact=false){
  const sides=compact?6:12
  const {nodes,links,pressure}=circulation()
  const wall:Surface={points:[],index:[]},phase:number[]=[]
  const sockets=nodes.map(()=>[] as Join[])
  const ends=links.map(v=>{
    const {a,b,path,radius}=v
    const start=socket(nodes[a],path.points[1],radius)
    const end=socket(nodes[b],path.points.at(-2)!,radius)
    sockets[a].push(start)
    sockets[b].push(end)
    return {v,start,end}
  })
  function profile(p:Vector3,u:Vector3,v:Vector3,r:number,t:number,count=sides){
    return Array.from({length:count},(_,i)=>{
      const a=i*Math.PI*2/count
      const q=p.clone().addScaledVector(u,r*Math.cos(a)).addScaledVector(v,r*Math.sin(a))
      phase.push(t)
      return wall.points.push(q)-1
    })
  }
  const rims=sockets.slice(0,2).map(([port],i)=>{
    const ring=profile(nodes[i],new Vector3(1,0,0),new Vector3(0,0,1),vesselRadius,i,12)
    port.ring=i?ring.slice().reverse():ring
    return ring
  })
  for(let i=2;i<nodes.length;i++){
    const ports=sockets[i]
    const width=Math.max(...ports.map(p=>p.width))*1.56
    branch(wall,phase,nodes[i],ports,1-pressure[i],sides,width,compact?13:38)
  }
  const v=new Vector3(),u=new Vector3(),p=new Vector3(),d=new Vector3()
  for(const {start,end,v:line}of ends){
    let previous=start.ring
    const {a,b,path,length,radius}=line
    const trim=(k:number)=>Math.max(...sockets[k].map(p=>p.width))*1.61
    const startAt=a===0?0:trim(a),endAt=b===1?length:length-trim(b)
    const step=line.capillary?(compact?21:5.1):radius*(compact?8:3.6)
    const n=Math.max(1,Math.ceil((endAt-startAt)/step))
    for(let j=1;j<n;j++){
      const t=(startAt+(endAt-startAt)*j/n)/length
      path.getPointAt(t,p)
      path.getTangentAt(t,d)
      u.set(1,0,0)
      if(Math.abs(d.x)>.8)u.set(0,1,0)
      u.addScaledVector(d,-u.dot(d)).normalize()
      v.crossVectors(d,u)
      const ring=profile(p,u,v,radius,1-pressure[a]*(1-t)-pressure[b]*t)
      if(previous.length!==ring.length)cuff(wall,previous,ring)
      else sleeve(wall,previous,ring.slice().reverse())
      previous=ring
    }
    if(previous.length!==end.ring.length)cuff(wall,previous,end.ring.slice().reverse())
    else sleeve(wall,previous,end.ring)
  }
  return {...wall,rims,phase}
}

let saved:ReturnType<typeof build>|undefined,coarse:typeof saved
export function bedWall(compact=false){return compact?(coarse??=build(true)):(saved??=build())}

export function channelWall(compact=false){
  const wall=bedWall(compact)
  return geometry(wall)
}
