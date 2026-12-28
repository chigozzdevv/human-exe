import type { Frame } from '#player'
import type { Depiction, Observation } from './activity.ts'
import { distribute,field as vascularField,series } from './regional.ts'
import { itinerary, names, type Site } from './itinerary.ts'
import { bindingSite, describeSite } from './sites.ts'
import type { RecordedRun } from './types.ts'
import { vitals } from './vitals.ts'
import references from '../../../data/parameters/hormones.json' with {type:'json'}

export type Rhythm = keyof typeof references
export interface Axis {
  kind: Rhythm
  matched: boolean
  phase: string
  level: number
  signal: string
  value: number
  incoming: boolean
  luteal: boolean
  summary: string
  qualifier: string
}

function route(ovarian:boolean) {
  const path=itinerary()
  path.step('body',.041)
  path.step('pituitary',.16)
  path.step(ovarian?'ovary':'testis',.29)
  path.step('steroid',.457)
  path.step('vein',.524)
  path.step('plasma',.644)
  path.step(ovarian?'uterus':'prostate',.736)
  path.step('binding',.916)
  path.step('body',1)
  path.places.vein=ovarian?'Left ovarian vein':'Left testicular vein'
  path.places.steroid=ovarian?'Ovarian cells':'Leydig cells'
  return path
}

function serumRoute([inlet,outlet]:[number,number]) {
  const path=itinerary()
  path.step('body',.041)
  path.step('pituitary',.16)
  path.step('vein',.29)
  path.step('heart',inlet)
  path.step('plasma',outlet)
  path.step('binding',.916)
  path.step('body',1)
  return path
}

function context(site:Site,axis:Axis) {
  switch(site){
    case 'pituitary':return 'The anterior pituitary releases luteinizing hormone into blood. It signals the '+(axis.kind==='cycle'?'ovary.':'Leydig cells of the testis.')
    case 'ovary':return axis.luteal?'The corpus luteum produces progesterone and estradiol after ovulation.':'Follicles receive blood through vessels in the outer theca. Granulosa cells inside the basement membrane make estradiol from androgen precursors.'
    case 'testis':return 'Blood supplies the Leydig cells in the tissue between seminiferous tubules.'
    case 'steroid':return axis.kind==='daytime'?'These are representative Leydig cells beside a capillary. They secrete testosterone into the interstitium.':
      axis.luteal?'This example shows steroid-producing luteal cells around capillaries.':
      'This is a section of a follicle wall. Vessels are on the theca side of the basement membrane. The granulosa layer is avascular at this stage.'
    case 'heart':return 'Blood from the vena cava enters the right atrium. The circulating hormone markers use the study serum reference.'
    case 'plasma':case 'vein':return 'Markers in blood scale with the selected serum value. The study does not measure each vessel separately.'
    case 'uterus':return 'The endometrium responds to ovarian hormones. The reference does not measure lining thickness.'
    case 'prostate':return 'The prostate is an androgen-responsive gland. These serum ratios do not specify local androgen levels.'
    default:return ''
  }
}

export function rhythm(run:RecordedRun,kind:Rhythm,key?:string,poses:Record<string,string>={}):Depiction {
  const cycle=kind==='cycle'
  const organ=route(cycle),serum=serumRoute(organ.sections.plasma)
  const binding=bindingSite(key)
  if(!binding || run.clock!==(cycle?'days':'hours') || run.start!==(cycle?0:8) || run.horizon!==(cycle?29:16))
    throw RangeError('Invalid endocrine reference')
  const structures=new Map(Object.entries(poses).map(([id,structure])=>{
    const site=bindingSite(structure)
    if(!site || run.channels[id]?.name!==site.name)throw RangeError('Unknown hormone structure '+structure)
    return [id,site]
  }))
  const peaks=run.fields.map(field=>{
    const peak=Math.max(...field.values.map(x=>x??NaN))
    if(!(peak>0)||field.values.some(v=>v==null||v<0))throw RangeError('Invalid serum measurements')
    return [field.key,peak] as const
  })
  const maximum=new Map(peaks)
  const times=run.time.map(t=>(t-run.start)*(cycle?86400:3600))
  const curves=new Map(run.fields.map(f=>[f.key,series(times,f.values.map(v=>v!/maximum.get(f.key)!))]))
  const subphase=run.time.map(day=>{
    if(!cycle)return -1
    const index=references.cycle.range.findIndex(([a,b])=>day>=a&&day<=b)
    if(index<0 || !Number.isInteger(day))throw RangeError('Day outside the reference subphases')
    return index
  })
  let last:Frame|undefined,previous:Observation
  function sample(frame:Frame):Observation {
    if(last===frame)return previous
    const {source,row,body,signal}=frame
    const matched=body===(cycle?'female':'male')
    const path=matched?organ:serum
    const progress=(source-run.start)/(run.horizon-run.start)
    const inspection=frame.inspecting?frame.view:undefined
    const target=inspection&&!Object.hasOwn(path.places,inspection)?'plasma':inspection
    const visit={...path.select(progress,target),effect:'rhythm'}
    const {site}=visit
    const field=run.channels[signal]
    const value=frame.values[signal]!
    const level=value/maximum.get(signal)!
    const i=subphase[row]
    const incoming=field.name==='Luteinizing hormone'
    const phase=cycle?references.cycle.phase[i]:field.name!
    const stamp=cycle?'Day '+frame.sampled:new Date(Math.round(frame.sampled*3600000)).toISOString().slice(11,16)
    const summary=stamp+' · '+(cycle?phase+' · ':'')+field.label+' '+value+' '+field.unit
    const qualifier=cycle?'Subphase median, n = '+references.cycle.n[i]+'. Standardised day 15 is aligned to the LH peak. This is not an individual forecast.':
      'Fitted total testosterone relative to 08:00 at this reference age. Absolute concentrations are unavailable.'
    const axis={kind,matched,phase,level,signal,value,incoming,luteal:i>=4,summary,qualifier}
    const pose=structures.get(signal)??binding!
    const [label,description]=describeSite(pose)
    const caveat=matched?'':' The '+(cycle?'female':'male')+' reference includes the corresponding organs. This view retains the same serum study.'
    const tissue=site==='binding'?(incoming?'This comparison shows estradiol, not LH. ':'')+description:context(site,axis)
    const title=site==='binding'?label:site==='body'?phase:site==='steroid'&&cycle?(axis.luteal?'Luteal cells':'Follicle wall'):path.places[site]??names[site]
    const cue=site==='binding'?(incoming?pose.name+' · '+pose.id:label):(site==='body'?'':title+' · ')+(cycle?phase+' · '+(incoming?'LH':field.name):phase)+' '+value+' '+field.unit
    const origin=!matched?'ra':incoming?['lDrain','rDrain']:['lGonadVein','rGonadVein']
    const colorant=vascularField(distribute(body,origin,curves.get(signal)!,times[row]))
    last=frame
    return previous={mode:'rhythm',axis,visit,inspection,progress,colorant,binding:pose,vital:vitals(30*progress),
      cue,detail:[tissue,summary+'.',qualifier+caveat].filter(Boolean).join(' ')}
  }
  return {sample,bindingSignals:structures,places:{...serum.places,...organ.places},sections:{...serum.sections,...organ.sections},
    guide:body=>body===(cycle?'female':'male')?organ:serum,source:'rhythm.2'}
}
