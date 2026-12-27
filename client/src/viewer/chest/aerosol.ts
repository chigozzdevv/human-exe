import { Vector3 } from 'three'
import type { Quantities } from '../../simulation/medicine/traces.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import { airPoint,expansion } from './motion.ts'
import { chestPoint } from '../heart/motion.ts'
import { seed, scatter } from '../flow/particles.ts'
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

export function droplets(chest:Chest,core:Vector3,state:Vitals,sample:Aerosol,
    mark:(p:Vector3,r:number,alpha:number)=>void) {
  const {volume,breath}=state.lung
  const {strength:s}=sample
  const p=new Vector3()
  for(let i=0;i<1816;i++){
    const {zone,radius,side,u}=chest.flow.point(i,volume,p,true)
    const key=zone==='mouth'?'air.mouth':zone==='trachea'?'air.trachea':side==='right'?'air.airwayR':'air.airwayL'
    const amount=s[key]
    if(!(amount>0))continue
    chestPoint(p,core,breath,p)
    const intensity=contrast(amount)*(.64+.34*scatter(i+218))*Math.min(1,Math.min(u,1-u)*55)
    mark(p,Math.min(.0017,radius*.83)*(.6+.7*scatter(i+21)),intensity)
  }
  for(const unit of chest.sides){
    const {site}=unit
    airStream(unit,state.lung,sample,(point,width,weight)=>{
      mark(airPoint(point,site,core,breath,expansion(state),p),width,weight)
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
  for(let i=0;i<(target?124:64);i++){
    const u=unit.stream.advance(i,volume)
    const r=unit.duct.radius(u)
    unit.distal.getPointAt(u,p)
    unit.distal.getTangentAt(u,tangent)
    v.set(Math.sin(i*1.84),Math.cos(i*.77),Math.cos(i*5.16))
    v.addScaledVector(tangent,-v.dot(tangent)).setLength(radial(i)*r*.63)
    p.add(v)
    if(target){
      const strength=target['air.airway'+suffix]*(1-u)+target['air.alveoli'+suffix]*u
      mark(p,.57*r,contrast(strength)*(.64+.34*scatter(i+218)),0)
    }else mark(p,.57*r,speed*(.4+.32*seed(i)),Number(airflow<0))
  }
}
