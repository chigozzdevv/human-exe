import { Vector3 } from 'three'
import { decode } from '../geometry.ts'
import type { Airway } from './fit.ts'

export type Branch={root:Airway,a:Vector3,b:Vector3,control:Vector3,radius:number,tip:number,parent:number,terminal:boolean}

export function bronchioles(routes:Airway[],packed:string,side:string,route:number,radiusRatio:number) {
  if(typeof packed!=='string'||!packed)throw Error('Missing '+side+' pulmonary branches')
  const data=new Int16Array(decode(packed).buffer)
  if(data.length%7)throw Error('Incomplete pulmonary branches')
  const branches:Branch[]=[]
  for(let i=0;i<data.length;i+=7) {
    const root=routes[data[i]],parent=data[i+1]
    if(root?.side!==side||parent< -1||parent>=0&&branches[parent]?.root!==root)throw Error('Detached bronchus')
    const a=parent<0?root.markers.at(-1)!:branches[parent].b
    const b=new Vector3(data[i+2],data[i+3]+120000,data[i+4]).multiplyScalar(1e-5)
    const ratio=data[i]===route?radiusRatio:1
    const radius=data[i+5]*1e-6*ratio,tip=Math.abs(data[i+6])*1e-6*ratio
    if(tip<=0||radius<=tip||b.distanceToSquared(a)<1e-9)throw Error('Invalid bronchiole')
    const from=parent<0?root.markers.at(-7)!:branches[parent].a
    const chord=b.clone().sub(a),length=chord.length()
    chord.divideScalar(length)
    const tangent=a.clone().sub(from).normalize()
    const curvature=.58*Math.min(1,length/(radius*4),.004/length)*(1+Math.min(0,chord.dot(tangent)))
    const control=chord.lerp(tangent,curvature).normalize().multiplyScalar(length*.45).add(a)
    control.lerp(a.clone().lerp(b,.45),.8265)
    branches.push({root,a,b,control,radius,tip,parent,terminal:data[i+6]<0})
  }
  return branches
}

export function bronchiolePoint({a,b,control}:Branch,t:number,p:Vector3){
  return p.copy(a).multiplyScalar((1-t)**2).addScaledVector(control,2*(1-t)*t).addScaledVector(b,t*t)
}

export { airwayTree as smallerAirways } from './bifurcation.ts'
