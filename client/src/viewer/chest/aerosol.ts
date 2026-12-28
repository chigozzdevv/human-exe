import { Vector3 } from 'three'
import type { Quantities } from '../../simulation/medicine/traces.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import { airPoint,expansion } from './motion.ts'
import { chestPoint } from '../heart/motion.ts'
import { density, fraction, seed, scatter } from '../flow/particles.ts'
import { liningRadius } from './acini.ts'
import type { Chest } from './fit.ts'

export type Aerosol={strength:Quantities}
export function aerosolSample(reading?:import('../../simulation/activity.ts').Observation):Aerosol|undefined {
  if(reading?.medicine?.effect==='aerosol')return reading.medicine
  const e=reading?.exposure
  if(e?.spec.route!=='inhaled'||!['mouth','trachea','airway','alveolus'].includes(reading?.visit?.site??''))return
  const p=e.phase
  const amount=Math.min(1,p*22)*Math.max(0,1-p*1.95)
  return {strength:{'air.mouth':amount,'air.trachea':amount,'air.airwayL':amount,
    'air.airwayR':amount,'air.alveoliR':amount,'air.alveoliL':amount}}
}
const radial=(i:number)=>.87*Math.sqrt(scatter(i+79))
export const throatRadius=(t:number)=>.0054+.0014*Math.sin(t*Math.PI*1.55)
const contrast=(v:number)=>1-Math.exp(-3.1*v**.71)
type Zone=ReturnType<Chest['flow']['point']>['zone']

// Sample equal areas of the sac, excluding the open duct at its lower pole.
const siteCount=900
export const streamCount=124
export const airSites=Array.from({length:siteCount},(_,i)=>{
  const z=1-1.82*(i+.5)/siteCount,angle=2*Math.PI*seed(i),r=Math.sqrt(1-z*z)
  const direction=new Vector3(r*Math.cos(angle),r*Math.sin(angle),z)
  return direction.multiplyScalar(liningRadius(direction))
})

export function suspendedDroplet(site:Vector3,i:number,volume:number,amount:number,p:Vector3){
  const t=fraction(scatter(i*41+9)+volume*.00066)
  p.set(Math.cos(i*1.34+t*8),Math.sin(t*4+i),Math.sin(i+t*8)).multiplyScalar(1.6).add(site)
  const diameter=1.25+scatter(i)
  const r=liningRadius(p)
  p.setLength(r-1.6-diameter*.5-21*(1-t)**2)
  const opacity=density(contrast(amount),i)*Math.min(1,12*t,12*(1-t))
  return {diameter,opacity,r}
}

export function airwayIndex(zone:Zone,side:string){
  if(zone==='mouth')return 0
  if(zone==='trachea')return 1
  if(zone==='bronchus')return 2
  return (zone==='bronchiole'?3:5)+Number(side==='left')
}

export function droplets(chest:Chest,core:Vector3,state:Vitals,sample:Aerosol,
    mark:(p:Vector3,d:number,r:number,alpha:number,channel:number)=>void) {
  const {volume,breath}=state.lung
  const {strength:s}=sample
  const p=new Vector3()
  for(let i=0;i<1816;i++){
    const {zone,radius,side,u}=chest.flow.point(i,volume,p,true)
    const key=zone==='mouth'?'air.mouth':zone==='trachea'?'air.trachea':side==='right'?'air.airwayR':'air.airwayL'
    const amount=s[key]
    if(!(amount>0))continue
    chestPoint(p,core,breath,p)
    const intensity=density(contrast(amount),i)*Math.min(1,Math.min(u,1-u)*55)
    mark(p,Math.min(.0017,radius*.6)*(.6+.7*scatter(i+21)),radius,intensity,airwayIndex(zone,side))
  }
  for(const unit of chest.sides){
    const {site}=unit
    airStream(unit,state.lung,sample,(point,width,weight)=>{
      const scale=expansion(state)
      mark(airPoint(point,site,core,breath,scale,p),width*scale,width*scale/.57,weight,airwayIndex('duct',unit.side))
    })
  }
}

type Unit=Chest['sides'][number]
type Mark=(p:Vector3,size:number,alpha:number,index:number)=>void

export function airStream(unit:Unit,lung:Vitals['lung'],sample:Aerosol|undefined,mark:Mark){
  const {volume,airflow}=lung
  const suffix=unit.side==='left'?'L':'R'
  const target=sample?.strength
  const speed=Math.min(1,Math.abs(airflow)/260)
  const p=new Vector3(),v=new Vector3(),tangent=new Vector3()
  for(let i=0;i<(target?streamCount:64);i++){
    const u=unit.stream.advance(i,volume)
    const r=unit.duct.radius(u)
    unit.distal.getPointAt(u,p)
    unit.distal.getTangentAt(u,tangent)
    v.set(Math.sin(i*1.84),Math.cos(i*.77),Math.cos(i*5.16))
    v.addScaledVector(tangent,-v.dot(tangent)).setLength(radial(i)*r*.63)
    p.add(v)
    if(target){
      const strength=target['air.airway'+suffix]*(1-u)+target['air.alveoli'+suffix]*u
      mark(p,.57*r,density(contrast(strength),i),0)
    }else mark(p,.57*r,speed*(.4+.32*seed(i)),Number(airflow<0))
  }
}
