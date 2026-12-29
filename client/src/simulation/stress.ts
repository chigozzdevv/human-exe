import { registerPassages } from '../player/transit.ts'
import { boundaries,field,series } from './regional.ts'
import type { Body } from '#player'
import { itinerary } from './itinerary.ts'
import { bindingSite,describeSite } from './sites.ts'
import type { Physiology,readings } from './physiology.ts'
import type { Observation } from './activity.ts'

export function stress(profile:ReturnType<typeof readings>['profile'],key?:string) {
  const binding=bindingSite(key)
  if(!binding||binding.name!=='Epinephrine')throw Error('Expected an epinephrine complex')
  const {step,select,places,sections,stops}=itinerary()
  step('adrenal',.115)
  step('medulla',.25)
  step('vein',.33)
  step('heart',.442)
  step('binding',.591)
  step('artery',.677)
  step('pressure',.822)
  step('heart',.936)
  step('body',1)
  registerPassages(stops,{effect:'pulse'})
  sections.heart=[.33,.442]
  const {time,series:signals}=profile
  const high=Math.max(...['aorta','adrenaline'].flatMap(k=>signals[k].values.map(v=>v??0)))
  const reference=(k:string)=>series(time,signals[k].values.map(v=>v==null?null:v/high))
  const aortic=reference('aorta'),systemic=reference('adrenaline')
  const project=(body:Body)=>boundaries(body,e=>e.from==='lv'?aortic:e.from==='ra'?systemic:undefined)
  const supply={female:project('female'),male:project('male')}
  function sample(body:Body,f:Physiology,progress:number,inspection:string|undefined,vital:Observation['vital']):Observation {
    const visit={...select(progress,inspection),effect:'pulse'}
    const {at,maximum,t}=f
    const drive=f.actions.findLastIndex(v=>t>v)
    const strength=[.3,0,.6,0,.9,0][drive]??0
    const peak=Math.max(maximum.aorta,maximum.adrenaline)
    const colorant=field(supply[body](t))
    const hormone={organ:'adrenal' as const,activity:strength,concentration:at.adrenaline!/peak}
    const pulse=Math.round(at.rate!)+' bpm'
    const pressure=Math.round(at.systolic!)+'/'+Math.round(at.diastolic!)+' mmHg'
    const reading=at.adrenaline!.toFixed(3)+' µg/L'
    const aorta=at.aorta!.toFixed(3)+' µg/L'
    let cue='Epinephrine · '+reading
    let detail='The stress input is '+strength+' on the model scale. Blood epinephrine is '+reading+' and the pulse is '+pulse+'.'
    switch(visit.site) {
      case 'adrenal':
      case 'medulla':
        cue=visit.site==='adrenal'?'Adrenal gland':'Epinephrine release'
        detail+=' The right adrenal medulla illustrates sympathetic activation and release from chromaffin cells. Pulse represents the source in the kidney vessels. The recording gives no local secretion rate.'
        break
      case 'binding':[cue,detail]=describeSite(binding!);break
      case 'heart':
        cue='Heart · '+pulse
        detail+=' The rate follows the recording. The valve movements use a reference cycle.'
        break
      case 'vein':
        detail+=' A representative vein carries blood toward the right heart. Gold follows the systemic measurement, which covers blood throughout the body.'
        break
      case 'pressure':
        cue='Blood pressure · '+pressure
        detail='The recorded pressure range is '+pressure+'. The pulse wave uses those limits. The artery wall illustrates expansion.'
        break
      case 'artery':
        cue='Aorta · '+aorta
        detail='The aortic epinephrine concentration is '+aorta+' while the overall blood concentration is '+reading+'.'
    }
    return {mode:'pulse',cue,detail,visit,hormone,physiology:f,binding,colorant,progress,vital,inspection}
  }
  return {places,sections,stops,sample}
}
