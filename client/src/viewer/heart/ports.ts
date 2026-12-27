import { Int8BufferAttribute,Vector3 } from 'three'
import type { VascularModel } from '../flow/routes.ts'
import { cardiacOrigin,chestPoint } from './motion.ts'

export const valves=[
  {index:0,tag:8,into:1,branch:0,leaflets:3,name:'Tricuspid valve'},
  {index:1,tag:10,into:null,branch:1,leaflets:3,name:'Pulmonary valve'},
  {index:4,tag:7,into:5,branch:8,leaflets:2,name:'Mitral valve'},
  {index:5,tag:9,into:null,branch:9,leaflets:3,name:'Aortic valve'},
] as const

export const inlets=[
  {index:0,tag:16,branch:51},
  {index:0,tag:17,branch:67},
  {index:4,tag:12,branch:7},
  {index:4,tag:13,branch:7},
  {index:4,tag:14,branch:4},
  {index:4,tag:15,branch:4},
] as const

export function portStation(path:Pick<VascularModel['branches'][number],'from'|'to'|'stations'|'phaseAt'>,origin:Vector3){
  const {stations}=path
  const returning=path.to==='ra'||path.to==='la'
  const aim=path.from==='rv'?new Vector3(.007,.041,-.009):
    path.from==='lv'?new Vector3(-.012,.022,-.002):
    path.to==='ra'?new Vector3(-.038,path.from==='ivc'?-.043:.052,-.004):
    path.from==='rAlveoli'?new Vector3(-.064,-.008,-.034):new Vector3(.042,.015,-.024)
  aim.add(origin)
  let index=1
  for(let j=2;j<stations.length-1;j++){
    if(returning&&path.phaseAt(j)>.69)continue
    if(stations[j].p.distanceToSquared(aim)<stations[index].p.distanceToSquared(aim))index=j
  }
  return index
}

function place(network:VascularModel){
  const mask=new Int8BufferAttribute(new Int8Array(network.address.count).fill(1),1)
  const origin=cardiacOrigin(network)
  const ports=new Map<number,number>()
  for(const {branch} of [...valves,...inlets]){
    if(ports.has(branch))continue
    const path=network.branches[branch]
    const rings=network.sections[branch]
    const returning=path.to==='ra'||path.to==='la'
    const atrium=path.from==='ra'||path.from==='la'
    const index=portStation(path,origin)
    ports.set(branch,index)
    for(const [j,ring]of rings.entries()){
      const keep=atrium?-1:Math.sign((j-index)*(returning?-1:1))
      for(const i of ring)mask.setX(i,keep)
    }
  }
  network.fluid.geometry.setAttribute('cardiacPort',mask)
  return ports
}

const byNetwork=new WeakMap<VascularModel,ReturnType<typeof place>>()

export function port(network:VascularModel,branch:number){
  let ports=byNetwork.get(network)
  if(!ports){
    ports=place(network)
    byNetwork.set(network,ports)
  }
  const index=ports.get(branch)!
  const {stations,phaseAt}=network.branches[branch]
  const center=stations[index].p
  const tangent=stations[index+1].p.clone().sub(stations[index-1].p).normalize()
  const positions=network.fluid.geometry.attributes.position
  const ring=network.sections[branch][index].map(i=>new Vector3().fromBufferAttribute(positions,i))
  return {center,index,ring,tangent,t:phaseAt(index),radius:stations[index].radius}
}

// A paired pulmonary return uses opposite halves of a single vessel rim and a shared divider.
export function distribute(source:ReturnType<typeof port>,left:Vector3,right:Vector3){
  const {ring,center}=source
  const axis=left.clone().sub(right)
  const half=ring.length/2
  if(!Number.isInteger(half))throw Error('Uneven pulmonary vessel section')
  const direction=ring.map(p=>p.clone().sub(center).dot(axis))
  let best=-Infinity,first=0
  for(let i=0;i<ring.length;i++){
    let total=0
    for(let j=1;j<half;j++)total+=direction[(i+j)%ring.length]
    if(total>best){best=total;first=i}
  }
  const p=ring[first],q=ring[(first+half)%ring.length]
  const divider=[.25,.5,.75].map(t=>p.clone().lerp(q,t))
  function arc(offset:number){
    return Array.from({length:half+1},(_,j)=>ring[(first+offset+j)%ring.length])
  }
  return [arc(0).concat(divider.slice().reverse()),arc(half).concat(divider)]
}

export function vesselRim(source:ReturnType<typeof port>,origin:Vector3,ring=source.ring){
  const points=ring.map(v=>v.clone())
  const center=new Vector3(),tangent=source.tangent.clone()
  const axis=source.center.clone().addScaledVector(source.tangent,.001)
  const mid=new Vector3()
  function move(breath:number){
    center.setScalar(0)
    for(const [i,v] of ring.entries())center.add(chestPoint(v,origin,breath,points[i]))
    center.divideScalar(points.length)
    chestPoint(axis,origin,breath,tangent).sub(chestPoint(source.center,origin,breath,mid)).normalize()
  }
  move(0)
  return {points,center,tangent,move,mid}
}
