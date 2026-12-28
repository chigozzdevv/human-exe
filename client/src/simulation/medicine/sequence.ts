import type { Binding, Profile, Timing } from './traces.ts'

import { profile as intake } from '../oral.ts'
import type { Selection } from '../molecular/program.ts'
import { itinerary,names,type Site } from '../itinerary.ts'
export type { Visit } from '../itinerary.ts'

export function sequence(spec:Binding,p:Profile,site=false,extension?:Selection,cortical=false) {
  const {route,effect}=spec
  const horizon=p.time.at(-1)!
  const inlet=route==='muscular'?'muscle':route==='inhaled'?'lungs':'vein'
  const timing:Timing=p.oral?[[0,0],[.027,.05],[.119,intake.carrier.transitSeconds+.86],[.154,18.5],
    [.226,925],[.362,3300],[.521,6100],[.79,13400],[1,horizon]]:
    effect==='aerosol'?[[0,0],[.071,30],[.104,p.start],[.137,33],[.235,33.16],[.36,34],[.53,38],[.69,52.96],[.83,96],[1,horizon]]:
    [[0,0],[route==='reversal'?.22:.083,p.start],[.354,p.start+16],[.5,p.start+60],[1,horizon]]
  const {places,sections,step:add,select,stops}=itinerary()
  const anchors=extension?[extension,...extension.then??[]]:[]
  const targets=anchors.map(item=>item.at)
  if(cortical)targets.push('barrier')
  function step(id:Site,to:number){
    const start=stops.at(-1)?.to??0
    let previous=stops.at(-1)?.id
    const queue:Site[]=[]
    for(const anchor of anchors){
      if(!anchor.after||anchor.after!==previous||Object.hasOwn(places,anchor.at))continue
      for(const part of [...anchor.via??[],anchor.at as Site]){
        if(!Object.hasOwn(names,part)||queue.includes(part)||Object.hasOwn(places,part))throw RangeError('Invalid stop '+part)
        queue.push(part)
        previous=part
      }
    }
    const width=(to-start)/(queue.length+1.35)
    for(const [i,part] of queue.entries())add(part,start+(i+1)*width)
    add(id,to)
  }
  if(p.oral) {
    step('body',.027)
    step('swallow',.119)
    step('stomach',.211)
    step('gut',.265)
    step('absorption',.337)
    step('portal',.38)
    step('liver',.436)
    step('sinusoid',.536)
    step('heart',.62)
    if(effect==='gastric') {
      step('stomach',.707)
      step('gland',.922)
      step('stomach',1)
      sections.stomach=[.119,.211]
    } else if(effect==='pressure') {
      step('artery',.70)
      if(site)step('binding',.797)
      step('pressure',.937)
      step('body',1)
    } else {
      step('kidney',site?.71:.747)
      step('tubule',site?.81:.88)
      if(site)step('binding',.922)
      step('bladder',1)
    }
  } else if(effect==='aerosol') {
    step('mouth',.165)
    step('trachea',.267)
    step('airway',.386)
    step('alveolus',.581)
    if(site)step('binding',.697)
    step('heart',.794)
    step('lungs',.948)
    step('body',1)
  } else {
    if(route==='reversal') step('lungs',.20)
    step(inlet,route==='reversal'?.267:.179)
    step('heart',.259+(route==='reversal'?.063:0))
    if(route!=='inhaled')step('lungs',.365)
    step('artery',.427)
    if(effect==='diuresis') {
      step('kidney',.525)
      step('glomerulus',.64)
      step('tubule',.781)
      places.carrier=names.carrier
      const [from,to]=sections.tubule
      sections.carrier=[from+.444*(to-from),from+.826*(to-from)]
      step('ureter',.89)
      step('bladder',1)
    } else if(effect==='block') {
      step('muscle',.565)
      step('junction',.707)
      step('channel',.821)
      step('lungs',.953)
      step('body',1)
    } else if(effect==='pulse') {
      if(site&&targets.includes('pressure')){
        step('pressure',.592)
        step('heart',.695)
        step('binding',.868)
        step('heart',.923)
      }else{
        if(site)step('binding',.562)
        step('pressure',.733)
        step('heart',.9)
      }
      step('body',1)
    } else if(effect==='sedation'||effect==='ventilation'){
      step('brain',cortical?.501:site?.554:.68)
      if(cortical)step('barrier',.582)
      if(site)step('binding',.685)
      step('lungs',.912)
      step('body',1)
    } else {
      step('liver',.631)
      step('kidney',.851)
      step('body',1)
    }
  }
  for(const {at,occurrence} of anchors)if(occurrence!=null){
    const visit=stops.filter(stop=>stop.id===at)[occurrence-1]
    if(!visit)throw RangeError('Missing visit '+occurrence+' to '+at)
    sections[at]=[visit.from,visit.to]
  }
  for (const id of ['body','heart','lungs','artery','vein','kidney','liver'] as const)
    if(id==='body'||id==='heart'||id==='lungs'||p.maximum.arterial>0)places[id]=names[id]
  if(p.series.brain) places.brain=names.brain
  if(p.oral){
    places.bladder=names.bladder
    delete sections.body
  }
  return {select,timing,places,sections,stops,targets}
}
