import { interval,fractionAt,type Timing } from '../measure.ts'
export { fractionAt,type Timing } from '../measure.ts'
import { transports } from '#data'
import type { Body } from '#player'
import { excursion } from '../respiration.ts'
import { circuit } from '../circulation.ts'
import { boundaries,field,series as history,type Concentrations } from '../regional.ts'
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
export interface Samples extends Concentrations {
  at:Quantities
  strength:Quantities
  total?:number
  product?:string
  urinaryFlux?:number
  sampled:number
  stamp:number
  unit:'µmol/L'|'µg/L'
}

function region({from,pool}:typeof circuit[number],oral:boolean) {
  if(from==='ra'||from==='ivc'&&!oral)return 'venous'
  if(from==='lv')return 'arterial'
  if(from.endsWith('Lung'))return oral?'lung':from[0]==='r'?'lungR':'lungL'
  if(from==='portal'||from==='hepatic')return oral?from:undefined
  if(pool!=='bed')return
  if(from==='liver')return 'liver'
  if(from==='bowel')return 'gut'
  if(from.endsWith('Kidney'))return oral?'kidney':from[0]==='r'?'kidneyR':'kidneyL'
  if(oral)return 'other'
  if(from==='spleen')return 'spleen'
  if(from.endsWith('Brain'))return 'brain'
  if(from==='coronary')return 'heart'
  if(from.endsWith('Hand')||from.endsWith('Foot'))return 'muscle'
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
  const mapping=circuit.map(e=>region(e,oral))
  const channels=new Set(mapping.filter(k=>k!=null))
  const peak=Math.max(...Array.from(channels,k=>maximum[k]??0))
  const metabolite=Math.max(...Array.from(channels,k=>maximum['met.'+k]??0))
  if(peak<=0||oral&&metabolite<=0)throw RangeError('Missing concentration profile for '+id)
  const reference=Math.max(peak,metabolite)
  const histories=new Map<string,ReturnType<typeof history>>()
  function transfer(body:Body,prefix=''){
    return boundaries(body,edge=>{
      const k=mapping[edge.index]
      if(!k)return
      const name=prefix+k,line=series[name]
      if(!line)return
      if(line.unit!==unit)throw RangeError('Incompatible blood channel '+name+' for '+id)
      if(!histories.has(name))histories.set(name,history(time,line.values.map(v=>v/reference)))
      return histories.get(name)
    })
  }
  const routing=new Map<Body,{parent:ReturnType<typeof transfer>,product?:ReturnType<typeof transfer>}>()
  function sample(t:number,body:Body):Samples {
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
    if(!routing.has(body))routing.set(body,{parent:transfer(body),product:metabolite?transfer(body,'met.'):undefined})
    const routes=routing.get(body)!
    const blood=field(routes.parent(t),routes.product?.(t))
    const flux=urinaryFlux?maxFlux?urinaryFlux[Math.min(i,urinaryFlux.length-1)]/maxFlux:0:undefined
    return {at,strength,...blood,total,product,stamp:t,sampled:time[i],unit,urinaryFlux:flux}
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
