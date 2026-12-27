import { interval,fractionAt,type Timing } from '../measure.ts'
export { fractionAt,type Timing } from '../measure.ts'
import { transports } from '#data'
import { excursion } from '../respiration.ts'
import { circuit } from '../circulation.ts'
import type { RecordedRun } from '../types.ts'
import { delivery } from '../delivery.ts'
import { baseline, ventilationAt, vitals } from '../vitals.ts'

export type Administration='oral'|'injection'|'infusion'|'inhaled'|'muscular'|'reversal'
export type Effect='diuresis'|'gastric'|'pressure'|'conversion'|'glucose'|'sedation'|'ventilation'|'pulse'|'block'|'exposure'|'aerosol'
export type Binding={route:Administration,effect:Effect,analyte?:string,mechanism?:'competitive'|'depolarizing'}
type Series={unit:string,values:number[]}
type Input={
  series:Record<string,Series>
  time?:number[]
  start?:number
  source:string
  id:string
  total?:number
  product?:string
  step?:number
}

export type Quantities=Record<string,number>
export interface Samples {
  at:Quantities
  strength:Quantities
  levels:Float32Array
  products?:Float32Array
  total?:number
  product?:string
  urinaryFlux?:number
  sampled:number
  stamp:number
  unit:'µmol/L'|'µg/L'
}

export function bed(a:string,b:string,pool:string,oral:boolean) {
  if(a==='ra'||a==='rv'||a==='trunk') return 'venous'
  if(a==='la'||a==='lv') return 'arterial'
  if(pool==='pulmonary') return oral?'lung':a[0]==='r'?'lungR':'lungL'
  if(pool==='artery') return 'arterial'
  if(a==='liver'||a==='hepatic') return a==='hepatic' && oral?'hepatic':'liver'
  if(a==='bowel'||a==='gut') return 'gut'
  if(a==='portal') return oral?'portal':'gut'
  if(a==='spleen'||a==='splenic') return oral?'other':'spleen'
  if(/^[lr](Kidney|Hilum)$/.test(a)) return oral?'kidney':a[0]==='r'?'kidneyR':'kidneyL'
  if(pool==='bed'||b.endsWith('Confluence')||a.endsWith('Ankle')) {
    if(oral)return 'other'
    if(a.endsWith('Brain')||a.endsWith('Drain'))return 'brain'
    if(a==='coronary')return 'heart'
    return 'muscle'
  }
  return 'venous'
}

export function profile(run:RecordedRun,file:string,id:string,spec:Binding) {
  const raw=transports[file] as Input|undefined
  if(!raw||raw.id!==id||run.clock!=='seconds'||run.start!==0||!raw.series) throw Error('Incompatible transport for '+id)
  const {series,product,total}=raw
  const oral=spec.route==='oral'
  const time=raw.time??run.time
  if(time[0]!==0||time.at(-1)!==run.horizon ||
    time.some((t,i)=>!Number.isFinite(t)||i && t<=time[i-1]||raw.step!=null && t!==i*raw.step)) throw Error('Invalid organ clock for '+id)
  const unit=oral?'µmol/L':'µg/L'
  const required:Record<string,string>=oral?{venous:unit,portal:unit,arterial:unit,liver:unit,kidney:unit,solid:'mg',
    lumen:'µmol',absorption:'µmol/min',conversion:'µmol/min','met.venous':unit,retained:'µmol',urine:'µmol',feces:'µmol'}:
    {venous:unit,plasma:unit,heartRate:'beats/min',cardiac:'L/min',respiration:'breaths/min',tidal:'mL'}
  if(spec.effect==='aerosol'){
    if(spec.route!=='inhaled')throw Error('An inhaler requires an airway route')
    Object.assign(required,{volume:'mL',resistance:'cmH₂O s/L',expiratory:'cmH₂O s/L'})
    for(const key of ['mouth','trachea','airwayL','airwayR','alveoliL','alveoliR']) {
      required[key]='µg'
      required['air.'+key]=unit
      if(series[key]?.values.some((v,i,line)=>i>0&&v<line[i-1]))throw Error('Decreasing deposited mass for '+key)
    }
  }
  if(spec.effect==='block'){
    if(spec.mechanism!=='competitive'&&spec.mechanism!=='depolarizing')throw Error('Unspecified transmission mechanism')
    Object.assign(required,{block:'fraction',muscle:unit})
    if(series.block?.values.some(n=>n>1))throw RangeError('Outside neuromuscular block scale')
  }
  if(spec.effect==='diuresis')Object.assign(required,{urineTotal:'mL',sodiumTotal:'g',sodium:'g/day',production:'mL/min',filtration:'mL/min'})
  if(spec.effect==='gastric')Object.assign(required,{active:'model units',acidity:'pH',secretion:'mmol/min',pellets:'mg'})
  if(spec.effect==='glucose')Object.assign(required,{glucose:'mmol',glucoseRate:'mmol/min'})
  if(spec.effect==='pressure'||spec.effect==='pulse')Object.assign(required,{systolic:'mmHg',diastolic:'mmHg'})
  if(oral && (!(total && total>0)||!product) || !oral && !(raw.start && raw.start>0 && raw.start<run.horizon)) throw RangeError('Missing exposure conditions')
  for(const [k,u] of Object.entries(required)) if(series[k]?.unit!==u) throw Error('Expected '+u+' for '+id+' / '+k)
  if(series.systolic?.values.some((v,i)=>!(v>=series.diastolic?.values[i]))) throw RangeError('Pressure endpoints reversed')
  const maximum:Quantities={}
  for(const [key,f] of Object.entries(series)) {
    if(f.values.length!==time.length || f.values.some(v=>!Number.isFinite(v)||v<0))throw RangeError('Invalid tissue samples for '+id+' / '+key)
    maximum[key]=Math.max(...f.values)
  }
  const urinaryFlux=series.urine?.values.slice(1).map((value,i)=>
    Math.max(0,value-series.urine.values[i])/(time[i+1]-time[i]))
  const maxFlux=urinaryFlux?Math.max(...urinaryFlux):0
  const names=Object.keys(series)
  const mapping=circuit.map(e=>bed(e.from,e.to,e.pool,oral))
  const peak=Math.max(...mapping.map(k=>maximum[k]??0))
  const metabolite=Math.max(...mapping.map(k=>maximum['met.'+k]??0))
  if(peak<=0||oral&&metabolite<=0)throw RangeError('Missing concentration profile for '+id)
  function sample(t:number):Samples {
    if(!Number.isFinite(t)||t<0||t>run.horizon)throw RangeError('Outside exposure range')
    const i=interval(time,t),j=Math.min(i+1,time.length-1)
    const mix=i===j?0:(t-time[i])/(time[j]-time[i])
    const at:Quantities={},strength:Quantities={}
    for(const name of names) {
      const line=series[name].values
      const value=line[i]+mix*(line[j]-line[i])
      at[name]=value
      strength[name]=maximum[name]?value/maximum[name]:0
    }
    const levels=Float32Array.from(mapping,key=>(at[key]??0)/peak)
    const products=metabolite?Float32Array.from(mapping,key=>at['met.'+key]/metabolite):undefined
    const flux=urinaryFlux?maxFlux?urinaryFlux[Math.min(i,urinaryFlux.length-1)]/maxFlux:0:undefined
    return {at,strength,levels,products,total,product,stamp:t,sampled:time[i],unit,urinaryFlux:flux}
  }
  return {sample,time,series,maximum,start:raw.start??0,oral,source:raw.source}
}

export type Profile=ReturnType<typeof profile>
export function drive(profile:Profile,points:Timing) {
  const {series,time,oral}=profile
  const pump=oral?undefined:delivery(time,series.heartRate.values,series.respiration.values,series.cardiac.values,points)
  return ({stamp,at}:Samples)=>{
    if(!pump) return vitals(30*fractionAt(stamp,points))
    const state=pump(stamp)
    const lung=ventilationAt(state.phase)
    if(series.volume) {
      const j=Math.min(time.length-2,interval(time,stamp))
      const line=series.volume.values
      const airflow=(line[j+1]-line[j])/(time[j+1]-time[j])
      return {seconds:state.seconds,heart:state.heart,
        lung:{...lung,volume:at.volume,breath:excursion(at.volume,line[0]),airflow}}
    }
    const flow=at.tidal/500*at.respiration/baseline.breaths
    return {seconds:state.seconds,heart:state.heart,
      lung:{...lung,breath:lung.breath*at.tidal/500,volume:2300+at.tidal*lung.breath,
        ventilation:lung.ventilation*flow,airflow:lung.airflow*flow}}
  }
}
