import { Vector3 } from 'three'
import type { Use } from '../../simulation/limb.ts'
import { fraction,scatter } from '../flow/particles.ts'
import { circulation, vesselRadius } from './bed.ts'
import type { Supply } from './connection.ts'

const passage=.656
const slow=.037

function population(){
  const {routes,dwell}=circulation()
  return routes.flatMap(route=>{
    const time=route.duration/dwell
    const period=2*passage+time
    const count=Math.ceil(3380*route.fraction*period)
    const phase=scatter(route.bed.a)
    return Array.from({length:count},(_,i)=>{
      const index=128*route.bed.a+i
      const angle=6.283185*scatter(index+31)
      const r=Math.sqrt(scatter(index+82))
      const offset=period*(i+phase+.26*(scatter(index+13)-.5))/count
      return {route,period,time,offset,x:r*Math.cos(angle),z:r*Math.sin(angle)}
    })
  })
}

let pool:ReturnType<typeof population>|undefined
export function traffic(unit:Supply){
  const cells=pool??=population()
  const inverse=unit.frame.clone().invert()
  const reach=passage*circulation().dwell*1e-6/(vesselRadius*vesselRadius)
  const across=new Vector3(),radial=new Vector3()
  const clock=(s:Use)=>s.through*slow/(unit.bed.ml*s.local/s.input)
  const position=(id:number,turns:number)=>{
    const {period,offset}=cells[id]
    return fraction((turns+offset)/period)*period-passage
  }
  function coarse(id:number,t:number,p:Vector3){
    const {time}=cells[id]
    if(t>=0&&t<time)return 0
    const drain=t>=time
    const leg=drain?unit.efferent:unit.afferent
    const arrival=(drain?t-time:-t)/passage
    const length=leg.track.getLength()
    const taper=Math.max(0,(arrival-.817)/.183)
    const d=arrival*reach+(length-reach)*taper**3
    leg.track.getPointAt(drain?d/length:1-d/length,p)
    return (drain?-1:1)*leg.width(Math.min(leg.length,d))
  }
  function local(id:number,t:number,p:Vector3,tangent:Vector3){
    const {route,time,x,z}=cells[id]
    let radius:number
    if(t>=0&&t<time)radius=route.sample(t/time,p,tangent)
    else{
      const r=coarse(id,t,p)
      if(p.distanceToSquared(unit.site)>.00224**2)return 0
      p.applyMatrix4(inverse)
      tangent.set(0,-1,0)
      radius=Math.abs(r)*1e6
    }
    if(radius>3.8/.88){
      const spread=.88*radius-3.8
      across.set(1,0,0)
      if(Math.abs(tangent.x)>.8)across.set(0,1,0)
      across.addScaledVector(tangent,-tangent.dot(across)).normalize()
      radial.crossVectors(tangent,across)
      p.addScaledVector(across,spread*x).addScaledVector(radial,spread*z)
    }
    return radius
  }
  return {unit,cells,clock,position,coarse,local}
}

export type Traffic=ReturnType<typeof traffic>
