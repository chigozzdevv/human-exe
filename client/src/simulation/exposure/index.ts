import { registerPassages } from '../../player/transit.ts'
import type { Selection } from '../molecular/program.ts'
import { registeredWindow } from '../molecular/timing.ts'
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

export function exposure(run:RecordedRun,spec:Pathway,id:string,index:number,name:string,key?:string,extension?:Selection):Depiction {
  const data=trace(run,spec,id,index)
  const {timing,places,sections,stops,select,clips}=journey(run,spec,data.peak)
  const anchors=extension?[extension,...extension.then??[]]:[]
  const windows=new Map(anchors.map(a=>[a.at,registeredWindow(a.at,a.window)[0]]))
  registerPassages(stops,{effect:spec.process??'distribution'},spec.route,windows)
  const binding=bindingSite(spec.binding??key)
  if(binding?.membrane?.source==='P31639')places.binding='SGLT2'
  if(!!binding!==!!sections.binding)throw RangeError('Invalid molecular reference for '+id)
  const color=circulation(spec,run,data.released,data.converted)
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
    const second=read.labels.second!=null&&(read.labels.second.key===frame.signal||read.labels.secondary?.key===frame.signal)
    const colorant=color(frame.body,read,second,frame.signal)
    const exposure:Exposure={...read,spec,phase:progress,channel:second?'second':'primary'}
    previous=frame
    return result={mode:'exposure',exposure,visit,surface,binding,colorant,gut,hormone,vital:vitals(30*progress),
      cue,detail,inspection,progress}
  }
  return {sample,places,sections,stops,clips,timing,source}
}
