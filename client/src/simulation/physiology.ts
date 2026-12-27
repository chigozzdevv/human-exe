import { transports } from '#data'
import type { RecordedRun, Samples } from './types.ts'
import { interval,samplePair,type Timing } from './measure.ts'

type Field={unit:string,values:Samples,integral?:string,factor?:number}
type Profile={scenario:string,source:string,samples:number,time:number[],actions:number[],series:Record<string,Field>}
type Archive={id:string,profiles:Profile[]}
export type Reading=Record<string,number|null>
export interface Physiology {
  at:Reading
  initial:Reading
  maximum:Record<string,number>
  minimum:Record<string,number>
  t:number
  first:number
  scenario:string
  actions:number[]
  row:number
}

function sceneTimes(p:Profile):Timing|undefined {
  const end=p.time.at(-1)!
  if(p.scenario==='Cough')return [[0,0],[.14,30],[.33,30.96],[.414,31.44],[.621,32.12],[.82,35],[1,end]]
  if(p.scenario==='HighAltitudeEnvironmentChange')return [[0,0],[.19,50],[.48,75],[.74,230],[1,end]]
  if(p.scenario==='ColdWaterSubmersion')return [[0,0],[.11,50],[.36,440],[.63,3650],[.789,4250],[1,end]]
  if(p.scenario==='ModerateDehydrationWithSaltWater')return [[0,0],[.24,120],[.55,2080],[1,end]]
}

export function readings(run:RecordedRun,file:string,id:string,index:number) {
  const archive=transports[file] as Archive|undefined
  const p=archive?.profiles?.[index]
  if(!p||archive?.id!==id||p.scenario!==run.track.scenario||!p.source||p.source!==run.track.sha512||
    p.samples!==run.track.samples||run.clock!=='seconds')throw Error('Incompatible physiology source for '+id)
  const {time,series,scenario,actions}=p
  if(time[0]!==run.start||time.at(-1)!==run.horizon||
    time.some((v,i)=>!Number.isFinite(v)||i&&v<=time[i-1])||actions.some(v=>!time.includes(v)))
    throw RangeError('Invalid physiology clock for '+id)
  const names=Object.keys(series)
  const initial:Reading={},minimum:Record<string,number>={},maximum:Record<string,number>={}
  for(const name of names) {
    const {unit,values,integral,factor}=series[name]
    const valid=values.filter(v=>v!=null)
    if(!unit||values.length!==time.length||!valid.length||valid.some(v=>!Number.isFinite(v))||
      integral&&(!series[integral]||!Number.isFinite(factor)||values[0]!==0))throw Error('Invalid profile '+id+' / '+name)
    initial[name]=values[0]
    minimum[name]=Math.min(...valid)
    maximum[name]=Math.max(...valid)
  }
  const keys:Record<string,string>=series.emg?{emg:'µV',relative:'mL',raw:'L/s'}:{rate:'beats/min',saturation:'fraction',output:'L/min'}
  if(series.volume)Object.assign(keys,{volume:'mL',air:'L/s'},series.emg?{}:{musclePressure:'cmH₂O'})
  else Object.assign(keys,{breaths:'breaths/min',tidal:'mL'})
  if(series.ambient)Object.assign(keys,{ambient:'mmHg',alveolarO2:'mmHg',arterialO2:'mmHg',oxygen:'mL/min',carbon:'mL/min'})
  if(series.sweat)Object.assign(keys,{sweat:'mg/min',sweatTotal:'g'})
  if(series.water)Object.assign(keys,{sodium:'g/L',blood:'L',urine:'mL/min',urineTotal:'mL',renal:'L/min',filtered:'mL/min'})
  if(series.synthesis)Object.assign(keys,{synthesis:'pmol/min',insulin:'µg/L',glucose:'mg/dL',intestinal:'mg/dL',chyme:'mL',
    absorption:'mL/min',absorptionTotal:'mL'})
  if(series.left)Object.assign(keys,{left:'mL/min',right:'mL/min',leftTotal:'mL',rightTotal:'mL',stored:'g/L',
    voidTotal:'mL',tubuleLeft:'g/L',sodiumReabsorption:'g/day'})
  if(series.water&&(series.water.unit!=='mL'||maximum.water>1050||minimum.water<0))
    throw Error('Unrepresentable gastric volume in '+file)
  for(const [key,unit] of Object.entries(keys)) {
    if(series[key]?.unit!==unit||series[key].values.includes(null))throw Error('Expected '+unit+' in '+file+' for '+key)
  }
  const timing=sceneTimes(p)
  if(timing?.some(([u,t],i)=>i&&(timing[i-1][0]>=u||timing[i-1][1]>=t)))throw RangeError('Invalid action order')
  function sample(t:number):Physiology {
    if(!Number.isFinite(t)||t<time[0]||t>time.at(-1)!)throw RangeError('Outside physiology recording')
    const i=interval(time,t),j=Math.min(i+1,time.length-1)
    const u=i===j?0:(t-time[i])/(time[j]-time[i])
    const at:Reading={}
    for(const k of names) {
      const values=series[k].values
      at[k]=k==='ambient'||k==='temperature'?values[i]:samplePair(values[i],values[j],u)
    }
    return {at,initial,minimum,maximum,t,first:time[i],row:i,scenario,actions}
  }
  return {sample,timing,source:p.source,profile:p}
}

export type PhysiologyProfile=ReturnType<typeof readings>['profile']
