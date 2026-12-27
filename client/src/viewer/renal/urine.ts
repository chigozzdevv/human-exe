import type {Vector3} from 'three'
import type {Medicine} from '../../simulation/medicine/index.ts'
import {ease} from '../atlas/journey.ts'
import {fraction,scatter,seed} from '../flow/particles.ts'
import type {Renal} from './fit.ts'

export const fluidColor=[[.67,.896,.976],[.67,.896,.976]]
export const papillaryExit=.26
export const pelvicExit=.42

type Region='tubule'|'pelvis'|'ureter'
type Course=Pick<Renal['sides'][number],'tubule'|'pelvis'|'canal'>

export function collect(route:Course,x:number,p:Vector3):{region:Region,t:number}{
  if(x<papillaryExit){
    const t=x/papillaryExit
    route.tubule.getPointAt(t,p)
    return {region:'tubule',t}
  }
  if(x<pelvicExit){
    const t=(x-papillaryExit)/(pelvicExit-papillaryExit)
    route.pelvis.getPointAt(t,p)
    return {region:'pelvis',t}
  }
  const t=(x-pelvicExit)/(1-pelvicExit)
  route.canal.getPoint(t,p)
  return {region:'ureter',t}
}

export function urinaryMarkers(route:Course,p:Vector3,travel:number,front:number,
  emit:(region:Region,i:number,diameter:number,weight:number)=>void){
  const factor=route.canal.getLength()/route.canal.curves[0].getLength()
  for(let i=0;i<116;i++){
    const x=fraction(seed(i)+.041*scatter(i)+travel)
    const {region,t}=collect(route,x,p)
    const tail=ease(x,papillaryExit-.034,papillaryExit+.042)
    const diameter=.0011+.0016*tail
    const wave=region==='ureter'?Math.exp(-280*(t*factor-front)**2):0
    const strength=1-.61*ease(x,pelvicExit,pelvicExit+.043)*(1-wave)
    emit(region,i,diameter,strength*(1-ease(x,.974,1)))
  }
}

export function output({at,strength,urinaryFlux}:Pick<Medicine,'at'|'strength'|'urinaryFlux'>){
  if(at.urineTotal!=null)return {rate:strength.production,travel:at.urineTotal*.21,fill:strength.urineTotal}
  if(at.glucoseRate!=null)return {rate:strength.glucoseRate,travel:strength.glucose*12,fill:0}
  if(at.urine!=null&&urinaryFlux!=null)return {rate:urinaryFlux,travel:strength.urine*12,fill:strength.urine}
}
