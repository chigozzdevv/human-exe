import type { PhysiologyProfile } from './physiology.ts'
import { delivery } from './delivery.ts'
import { interval,type Timing } from './measure.ts'
import type { RecordedRun } from './types.ts'
import { baseline, recordedBeat, restingOutput, ventilationAt, type Vitals } from './vitals.ts'
import { engine } from './engine.ts'

export const deadSpace=engine.dead_space_ml()
const columns=41
const cache=new WeakMap<object,Float64Array>()
const cycle=(n:number)=>n-Math.floor(n)

export function traceWave(run:RecordedRun,motion=1,profile?:PhysiologyProfile) {
  const trace=profile?.series.volume||profile?.series.work?profile:undefined
  const key=trace??run.track
  const time=trace?.time??run.time
  const field=(name:string,unit:string)=>run.fields.find(f=>f.name===name && f.unit===unit)
  const volume=trace?.series.volume??field('Lung volume','mL'),demand=trace?.series.work?trace.series.consumption:field('Oxygen use','mL/min')
  const output=trace?.series.output
  const breathe=trace?.series.breaths??field('Breathing rate','breaths/min'),heart=trace?.series.rate??field('Heart rate','beats/min')
  if(run.clock!=='seconds'||run.start!==0||run.horizon>3600 || !volume&&!demand) return
  if([volume,demand,breathe,heart,output].some(f=>f&&(f.values.length!==time.length||f.values.some(v=>v==null)))) return
  const prepare=()=>{
    const saved=cache.get(key)
    if(saved) return saved
    const ptr=engine.lung_input(time.length)
    if(!ptr) throw RangeError('Respiratory trace length outside range')
    const data=new Float64Array(engine.memory.buffer,ptr,time.length*6)
    time.forEach((t,i)=>data.set([t,heart?.values[i]??baseline.pulse,breathe?.values[i]??baseline.breaths,
      demand?.values[i]??250,volume?.values[i]??0,output?output.values[i]!*1000/60:0],i*6))
    const result=engine.lung_compute()
    if(!result) throw RangeError('Unsupported respiratory measurements')
    const rows=new Float64Array(engine.memory.buffer,result,engine.lung_length()).slice()
    if(rows.length%columns!==0||rows.at(-columns)!==run.horizon)throw Error('Respiratory engine mismatch')
    cache.set(key,rows)
    return rows
  }
  return (seconds:number):Vitals=>{
    if(!(seconds>=0 && seconds<=run.horizon)) throw RangeError('Outside respiratory trace')
    const data=prepare()
    let lo=0,hi=data.length/columns-1
    while(lo+1<hi) {
      const m=(lo+hi)>>1
      if(data[m*columns]<=seconds) lo=m
      else hi=m
    }
    const a=lo*columns,b=hi*columns
    const t=(seconds-data[a])/(data[b]-data[a])
    const read=(i:number)=>data[a+i]+t*(data[b+i]-data[a+i])
    const gas=(i:number)=>({
      alveolar:read(4+i),capillary:read(6+i),arterial:read(8+i),venous:read(10+i),
      flux:read(12+i),metabolism:read(14+i),transfer:read(16+i),inspired:read(18+i),
      expired:read(20+i),used:read(22+i),total:read(24+i),
    })
    const heart=recordedBeat(cycle(read(27)*motion),read(40),read(28))
    const lung={
      phase:cycle(read(26)),volume:read(1),airflow:volume?(data[b+1]-data[a+1])/(data[b]-data[a]):read(2),
      ventilation:read(3),breath:excursion(read(1),volume?.values[0]??2300),oxygen:gas(0),carbon:gas(1),
    }
    let air=read(34)
    if(motion<1 && !volume) {
      const phase=cycle(read(26)*motion)
      const expansion=.5-.5*Math.cos(phase*2*Math.PI)
      air=2300+read(37)*expansion
      lung.breath=excursion(air+deadSpace*expansion,2300)
      const cycles=(data[b+26]-data[a+26])/(data[b]-data[a])
      lung.airflow=Math.PI*Math.sin(phase*2*Math.PI)*(read(37)+deadSpace)*cycles
    }
    return {feedback:{peripheral:read(38),central:read(39),measured:!!volume},seconds:(read(35)+read(36))*motion/restingOutput,lung,heart,
      work:{output:read(28),share:read(29),use:read(30),oxygen:read(31),carbon:read(32),demand:read(33),air,muscleMl:read(35)*motion,otherMl:read(36)*motion}}
  }
}

export function excursion(ml:number,base:number) {
  const v=(ml-base)/500
  return Math.max(-1,Math.min(3.65,v<=1?v:1+2.65*(1-Math.exp((1-v)/3))))
}

export function response(run:RecordedRun,representative=false,profile?:PhysiologyProfile,timing?:Timing) {
  if(run.clock!=='seconds') return
  const series=(name:string,unit:string)=>run.fields.find(f=>f.name===name && f.unit===unit)?.values
  const motion=representative&&!series('Lung volume','mL')?Math.min(1,30/(run.horizon-run.start)):1
  const dynamic=traceWave(run,motion,profile)
  if(dynamic) return dynamic
  const pulse=profile?.series.rate?.values??series('Heart rate','beats/min'),breaths=profile?.series.breaths?.values??series('Breathing rate','breaths/min')
  if(!pulse && !breaths) return
  const time=profile?.time??run.time
  const pump=delivery(time,pulse,breaths,profile?.series.output?.values,timing,motion)
  const tidal=profile?.series.tidal?.values??series('Tidal volume','mL')
  return (seconds:number):Vitals=>{
    if(!Number.isFinite(seconds)||seconds<run.start||seconds>run.horizon)throw RangeError('Outside physiological trace')
    const i=interval(time,seconds)
    const state=pump(seconds),breath=ventilationAt(state.phase)
    const current=tidal?.[i]??500,next=tidal?.[i+1]??current
    const size=seconds===time[i]?current:current+(seconds-time[i])/(time[i+1]-time[i])*(next-current)
    const movement=excursion(2300+size*breath.breath,2300)
    const factor=state.breaths/baseline.breaths*size/500
    return {seconds:state.seconds,heart:state.heart,
      lung:{...breath,breath:movement,volume:2300+size*breath.breath,airflow:breath.airflow*factor,
        ventilation:breath.ventilation*factor}}
  }
}
