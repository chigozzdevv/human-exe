import { engine } from './engine.ts'
import network from '../../../data/parameters/circulation.json' with { type: 'json' }
import exercise from '../../../data/recordings/activities/exercise.json' with { type: 'json' }

const resting = (name: string) => exercise.tracks[0].groups.find(g => g.name === name)!.series[0].values[0]
export const baseline = Object.freeze({ pulse:resting('Heart rate'), breaths:resting('Breathing rate') })
const unit = (value:number) => Math.max(0,Math.min(1,value))
const part = (x:number) => x-Math.floor(x)
const chambers = [0,1,4,5] as const

export function circulationAt(phase:number, rate=baseline.pulse) {
  if (!(rate>=45 && rate<=180) || !(phase>=0 && phase<=1)) throw RangeError('Outside cardiac reference')
  const series = (start:number) => Array.from({length:8},(_,i)=>engine.cardiac(rate,phase,start+i))
  const volume=series(0), pressure=series(8), flow=series(16), passed=series(24)
  const stroke=engine.cardiac(rate,phase,40)
  const duration=60/rate
  const offset=passed.map(v=>duration*(v/stroke-phase))
  const opening=chambers.map(i=>Math.sqrt(unit(flow[i]/(i%2===0?390:620))))
  const beat=unit((engine.cardiac(rate,0,5)-volume[5])/stroke)
  return {phase,rate,volume,pressure,flow,passed,stroke,offset,opening,beat}
}

const start=circulationAt(0)
const mean=start.volume.map((_,i)=>engine.cardiac(baseline.pulse,0,32+i))
const pumpOutput=start.stroke*baseline.pulse/60
export const restingOutput=network.edges.reduce((total,edge)=>total+(edge.from==='lv'?edge.flow:0),0)/60

export function recordedBeat(phase:number,rate:number,output=rate*start.stroke/60) {
  const stroke=output*60/rate
  if(!(rate>0&&rate<=240&&stroke>=40&&stroke<=140))throw Error('Unrepresentable recorded beat')
  const scale=stroke/start.stroke
  const beat=circulationAt(phase)
  beat.stroke=stroke
  beat.rate=rate
  let shift=0
  // Preserve mean blood volume and shift each boundary by its share of the change at the start of the beat.
  for(let i=0;i<mean.length;i++){
    beat.volume[i]=mean[i]+(beat.volume[i]-mean[i])*scale
    beat.passed[i]*=scale
    beat.flow[i]*=output/pumpOutput
    shift-=(start.volume[i]-mean[i])*(scale-1)/restingOutput
    beat.offset[i]=(beat.passed[i]-stroke*phase)/restingOutput+shift
  }
  beat.beat*=scale
  beat.opening=chambers.map(i=>Math.sqrt(unit(beat.flow[i]/(i%2===0?390:620))))
  return beat
}

export function ventilationAt(phase:number) {
  if (!(phase>=0 && phase<=1)) throw RangeError('Outside breathing reference')
  const read=(i:number)=>engine.respiratory(phase,i)
  const gas=(index:number)=>({
    alveolar:read(4+index), capillary:read(6+index), arterial:read(8+index), venous:read(10+index),
    flux:read(12+index), metabolism:read(14+index), transfer:read(16+index),
    inspired:read(18+index), expired:read(20+index), used:read(22+index), total:read(24+index),
  })
  return {phase,breath:read(0),volume:read(1),airflow:read(2),ventilation:read(3),oxygen:gas(0),carbon:gas(1)}
}

export type Vitals = ReturnType<typeof vitals> & {
  feedback?:{peripheral:number,central:number,measured:boolean}
  stride?:import('./movement.ts').Stride
  temperature?:number
  measured?:{saturation:number,oxygen?:number,carbon?:number}
  work?:{output:number,share:number,use:number,oxygen:number,carbon:number,demand:number,air:number,muscleMl:number,otherMl:number}
}
let last: {seconds:number, heart:ReturnType<typeof circulationAt>, lung:ReturnType<typeof ventilationAt>} | undefined
export function vitals(seconds:number) {
  if (!Number.isFinite(seconds) || seconds<0) throw RangeError('Invalid body time')
  if (last?.seconds===seconds) return last
  const heart=circulationAt(part(seconds*baseline.pulse/60))
  const lung=ventilationAt(part(seconds*baseline.breaths/60))
  return last={seconds,heart,lung}
}
