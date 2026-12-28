import type { Frame } from '#player'
import type { Depiction,Observation } from '../activity.ts'
import { fractionAt } from '../measure.ts'
import { revision } from '../revision.ts'
import { bindingSite } from '../sites.ts'
import { vitals } from '../vitals.ts'
import type { RecordedRun } from '../types.ts'
import { circulation } from './distribution.ts'
import { describe } from './detail.ts'
import { delivery } from './intake.ts'
import { journey,type Pathway } from './path.ts'
import { trace,type Readout } from './signals.ts'

export type Exposure=Readout & {spec:Pathway,phase:number,channel:'primary'|'second'}

export function exposure(run:RecordedRun,spec:Pathway,id:string,index:number,name:string,key?:string):Depiction {
  const data=trace(run,spec,id,index)
  const {timing,places,sections,select,clips}=journey(run,spec,data.peak)
  const binding=bindingSite(spec.binding??key)
  if(binding?.membrane?.source==='P31639')places.binding='SGLT2'
  if(!!binding!==!!sections.binding)throw RangeError('Invalid molecular reference for '+id)
  const color=circulation(spec,data.sample({row:0,signal:'',source:run.start}))
  const skin=spec.route==='injection'||spec.route==='patch'?spec.route:undefined
  const source='route1-'+revision([spec,binding?.id])
  let previous:Frame|undefined,result:Observation
  function sample(frame:Frame):Observation {
    if(frame===previous)return result
    const read=data.sample(frame)
    const progress=fractionAt(frame.source,timing)
    const inspection=frame.inspecting?frame.view:undefined
    const visit={...select(progress,inspection),effect:spec.process??'distribution'}
    const {site}=visit
    const [cue,detail]=describe(name,spec,visit,frame,read,binding)
    const gut=delivery(spec,read)
    const s=read.strength
    const hormone=sections.pancreas&&s.insulin!=null?{organ:'pancreas' as const,activity:s.insulin,concentration:s.insulin,
      glucose:s.glucose??undefined}:undefined
    const surface=skin&&(!inspection||site==='skin')?{
      kind:skin,phase:inspection?.5:progress<sections.skin[0]?.28*(progress/sections.skin[0]-1):(progress-sections.skin[0])/(sections.skin[1]-sections.skin[0]),
      inspect:!!inspection,concentration:s.plasma??undefined,released:read.release??undefined,rate:read.absorption??undefined,
    }:undefined
    const colorant=color(frame.body,read)
    const second=read.labels.second?.key===frame.signal||read.labels.secondary?.key===frame.signal&&s.second!=null
    if(second&&s.second!=null) {
      colorant.levels.fill(s.second)
      colorant.products?.fill(s.secondary??0)
    }
    const exposure:Exposure={...read,spec,phase:progress,channel:second?'second':'primary'}
    previous=frame
    return result={mode:'exposure',exposure,visit,surface,binding,colorant,gut,hormone,vital:vitals(30*progress),
      cue,detail,inspection,progress}
  }
  return {sample,places,sections,clips,timing,source}
}
