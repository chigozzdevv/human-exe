import { CatmullRomCurve3,Float32BufferAttribute,Vector3,type BufferGeometry } from 'three'
import { geometry,meshData } from '../flow/collar.ts'
import { outletAt,type Branch } from '../flow/socket.ts'
import type { VascularModel } from '../flow/routes.ts'
import { taper } from '../flow/taper.ts'
import { ease } from '../atlas/journey.ts'

export function port(network:VascularModel,branch:Branch,guide:Vector3){
  const source=network.fluid.geometry
  const rings=network.sections[branch.index]
  const stations=branch.stations
  const region=new Map<number,number>()
  const faces=rings.map(()=>[] as number[])
  for(let i=1;i<rings.length-1;i++){
    if(Math.abs(stations[i].p.y-guide.y)>.061)continue
    for(const v of rings[i])region.set(v,i)
  }
  const index=source.index!.array
  for(let i=0;i<network.labels.length;i++){
    if(network.labels[i]!==branch.index)continue
    const a=index[3*i],b=index[3*i+1],c=index[3*i+2]
    const u=region.get(a),v=region.get(b),w=region.get(c)
    if(u&&v&&w)faces[Math.min(u,v,w)].push(a,b,c)
  }
  // A missing triangle belongs to an existing side branch.
  const intact=(i:number)=>!!rings[i]?.length&&faces[i].length===6*rings[i].length
  let k=-1,best=Infinity
  for(let i=1;i<rings.length-2;i++){
    if(!intact(i))continue
    const gap=Math.abs(.5*(stations[i].p.y+stations[i+1].p.y)-guide.y)
    if(gap<best){best=gap;k=i}
  }
  if(k<0)throw Error('No intact wall near the cutaneous bed')
  let first=k,last=k+1
  while(intact(first-1)&&stations[first].p.distanceTo(stations[k].p)<.039)first--
  while(intact(last)&&stations[last].p.distanceTo(stations[k+1].p)<.039)last++
  const ids=new Map<number,number>()
  const points:Vector3[]=[],weights:number[]=[]
  const rows=rings.map((ring,i)=>{
    if(i<first||i>last)return []
    const weight=(first===k?1:ease(i,first,k))*(last===k+1?1:ease(last-i,0,last-k-1))
    return ring.map(v=>{
      ids.set(v,points.length)
      weights.push(weight)
      return points.push(new Vector3().fromBufferAttribute(source.attributes.position,v))-1
    })
  })
  const patch=faces.slice(first,last).flat().map(j=>ids.get(j)!)
  const phase=branch.phaseAt(k+.5)
  const {p,t,n,center,radius}=outletAt(branch,guide,{points,index:patch.slice()},[],rows,phase)
  function fit(link:BufferGeometry,enter:boolean,sides:number){
    const skin=meshData(link)
    const wall={points:[...points,...skin.points],index:patch.slice()}
    const joint=outletAt(branch,guide,wall,[],rows,phase)
    const ring=Array.from({length:sides},(_,i)=>points.length+(enter?i:skin.points.length-i-1))
    joint.cut(ring)
    for(const id of skin.index)wall.index.push(id+points.length)
    const model=geometry(wall)
    const opacity=new Float32Array(wall.points.length).fill(1)
    opacity.set(weights)
    model.setAttribute('junction',new Float32BufferAttribute(opacity,1))
    return model
  }
  return {branch,t,p,n,center,radius,fit}
}

export function connector(node:ReturnType<typeof port>,path:Vector3[],enter:boolean){
  const {p,center,n,radius}=node
  const away=center.clone().addScaledVector(n,Math.max(.0012,radius*4))
  const anchors=[center,away,...path]
  const vessel=new CatmullRomCurve3(enter?anchors:anchors.reverse())
  vessel.arcLengthDivisions=580
  const length=vessel.getLength(),bridge=center.distanceTo(p)
  const width=(t:number)=>38e-6+(radius-38e-6)*(enter?1-t:t)**1.24
  const offset=(t:number)=>enter?(t*(length+bridge)-bridge)/length:t*(length+bridge)/length
  function getPointAt(t:number,target=new Vector3()){
    const u=offset(t)
    if(u<0)return target.lerpVectors(p,center,t*(length+bridge)/bridge)
    if(u>1)return target.lerpVectors(p,center,(1-t)*(length+bridge)/bridge)
    return vessel.getPointAt(u,target)
  }
  function tube(sides:number){
    return taper(vessel,width,128,sides,enter?2.6:-2.6)
  }
  return {getPointAt,getTangent:(t:number)=>vessel.getTangent(t),tube,width:(t:number)=>width(Math.min(1,Math.max(0,offset(t))))}
}
