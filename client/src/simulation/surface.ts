import type { Physiology } from './physiology.ts'

export type Surface={
  kind:'thermal'|'sweat'|'patch'|'injection'|'adipose'
  phase:number
  inspect?:boolean
  contact?:boolean
  skin?:number
  core?:number
  perfusion?:number
  perfused?:number
  sweat?:number
  released?:number
  concentration?:number
  interstitial?:number
  rate?:number
  available?:boolean
}
export function exchange(data:Physiology,progress:number,inspection?:string) {
  const {at,actions,t}=data
  const inspect=inspection==='skin'||inspection==='sweat'
  const water=at.temperature!=null
  const dehydrated=at.outside!=null
  if(inspection&&!inspect || !water&&!dehydrated&&(!inspect||at.skinFlow==null))return
  const phase=inspect?.54:water?(progress-.2)/.388:(progress-.053)/.376
  const contact=water&&at.temperature!==data.initial.temperature
  const skin:Surface={
    kind:water?'thermal':'sweat',phase,inspect,contact,
    skin:at.skin!,core:at.core!,perfusion:at.skinFlow??undefined,perfused:at.skinTotal??undefined,sweat:at.sweat??undefined,released:at.sweatTotal??undefined,
  }
  let cue:string,detail:string
  if(water) {
    cue=(contact?'In water':'Skin')+' · '+at.skin!.toFixed(1)+' °C'
    if(phase>1.08&&!inspect)cue=(t>=actions[2]?'Warming':'Core')+' · '+at.core!.toFixed(1)+' °C'
    detail=(contact?'The model is in '+at.temperature+' °C water. ':'The model is in '+at.temperature+' °C air. ')+
      'Skin is '+at.skin!.toFixed(1)+' °C and the core is '+at.core!.toFixed(1)+' °C. Color follows the skin temperature. This run has no local sweat or capillary flow measurement.'
    if(t>=actions[2]) detail+=' The archive applies external heat during recovery.'
  } else {
    cue='Sweating · '+(at.sweat!/1000).toFixed(2)+' g/min'
    detail='Whole-body sweat loss is '+(at.sweat!/1000).toFixed(2)+' g/min, totalling '+at.sweatTotal!.toFixed(1)+' g. Skin blood flow is '+Math.round(at.skinFlow!)+' mL/min. The sample illustrates one coiled gland and its duct.'
    if(dehydrated) {
      if(phase>=1.12&&!inspect)cue='Blood volume · '+at.blood!.toFixed(2)+' L'
      detail+=' This extreme simulation starts dehydrated and includes a salt-water intervention at 120 s. It is unsuitable for hydration guidance.'
    }
  }
  return {skin,cue,detail}
}
