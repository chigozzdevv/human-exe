import type { Experience } from '#events'
import type { Frame } from '#player'
import type { Observation } from '../simulation/activity.ts'
import { transitAt } from '../player/transit.ts'
import { tracerChannels } from '../simulation/exposure/distribution.ts'
import { names } from '../simulation/itinerary.ts'
import { compound,type Scene } from '../simulation/molecular/library.ts'
import { activeReference,molecularAnswer } from './molecular.ts'

const place=/^(?:where (?:am i|are we)(?: in the body)?|what am i (?:seeing|looking at)|what (?:part of the body|organ|structure|scale) is this|which (?:organ|tissue|part of the body) (?:am i|are we) in)(?: (?:right )?now)?$/
export const asksWhere=(text:string)=>place.test(text)
const markers=/^(?:what(?:'s| is| are| do)|explain) (?:(?:the|those|these|that|this) )?(?:(?:gold(?:en)?|yellow|purple|violet|glowing|bright|colou?red) )?(?:particles?|markers?|tracers?|dots?|specks?|trails?|gold|gold stuff|gold like stuff|colou?rs?)(?: (?:mean|show|represent|here|doing here))?$/
const discs=/^what (?:are|do) (?:the |those |these )?red (?:dis[ck]s|cells|blood cells|circles)(?: (?:mean|represent|do|here))?$/

const surroundings:Record<NonNullable<Scene['vicinity']>,string>={
  brush:'The projections are microvilli on the cell surface.',
  lumen:'This view is in the fluid inside the gut.',
  endplate:'The nerve ending faces a folded muscle membrane.',
  synapse:'The gap separates the sending and receiving cells.',
  presynaptic:'The small sacs sit inside the sending nerve ending.',
  muscle:'The surrounding filaments form part of a muscle fibre.',
  internal:'This view follows a membrane inside the cell.',
  redCell:'A supporting mesh lies beneath the red cell membrane.',
  vesicle:'The surrounding membrane encloses a lysosome.',
  secretory:'The round structures are secretory granules.',
  emulsion:'The curved surface separates a lipid droplet from water.',
  endothelium:'This membrane belongs to a cell lining a blood vessel.',
  junction:'The two membranes meet at a junction between cells.',
}

function time(frame:Frame){
  const {run,source}=frame
  const unit=run.track?run.clock:'minutes'
  if(unit==='percent')return Number(source.toFixed(2))+'%'
  const total=source*({seconds:1,minutes:60,hours:3600,days:86400})[unit]
  if(Math.abs(total)<60)return Number(total.toFixed(2))+' s'
  const minutes=Math.floor(Math.abs(total)/60)
  const when=minutes>=1440?Math.floor(minutes/1440)+' d '+Math.floor(minutes/60)%24+' h':
    minutes>=60?Math.floor(minutes/60)+' h '+minutes%60+' min':
    minutes+' min '+Math.floor(Math.abs(total)%60)+' s'
  return (total<0?'−':'')+when
}

function current(event:Experience,frame:Frame,state:Observation){
  const sample=state.molecular
  if(sample&&sample.weight>.5){
    const {script,free}=sample
    const focus=free?compound(free).name:state.cue||script.title
    const label=script.section===focus?focus:script.section+' · '+focus
    const context=script.vicinity&&sample.camera<.17?surroundings[script.vicinity]:undefined
    const meaning=sample.pair!=null?'The structures are aligned to compare the change.':
      free&&!script.permeation?'The free structure is magnified separately from the protein.':context
    return label+'.'+(meaning?' '+meaning:'')
  }
  if(state.cortical?.place)return state.cue+'. '+state.detail.split('. ')[0].replace(/\.$/,'')+'.'
  const visit=state.medicine??state.visit
  const path=visit&&!state.axis?transitAt(visit,state.exposure?.spec.route):undefined
  if(path&&path.weight>.55&&state.cue)return state.cue+'.'
  const binding=state.medicine?.binding??state.binding
  if(visit?.site==='binding'&&binding)return binding.target+' · '+binding.name+' (PDB '+binding.id+').'
  const depiction=event.depiction!
  const sections=depiction.nativeSections??depiction.sections
  const target=state.inspection??Object.keys(sections).filter(id=>{
    const [a,b]=sections[id]
    return a<=state.progress&&state.progress<b
  }).sort((l,r)=>sections[l][1]-sections[l][0]-(sections[r][1]-sections[r][0]))[0]
  const skin=state.surface
  const cutaneous=skin&&(skin.inspect||skin.phase>=0&&skin.phase<=1)
  const title=cutaneous?'Skin':visit?names[visit.site]:depiction.places[target]
  const cue=state.cue||event.name
  return title&&!cue.toLowerCase().includes(title.toLowerCase())?title+' · '+cue+'.':cue+'.'
}

export function orientation(text:string,event:Experience,frame:Frame,state?:Observation){
  if(frame.volume||frame.solute||frame.chart)return
  const tour=event.journey
  if(asksWhere(text)){
    if(state)return time(frame)+' · '+current(event,frame,state)
    if(tour)return time(frame)+' · '+tour.cue(frame)+'.'
  }
  if(!markers.test(text)&&!discs.test(text))return
  const visit=state?.medicine??state?.visit
  const here=visit?.site??tour?.place?.(frame)
  if(state?.cortical?.place||here==='micrograph'||here==='synapse')return state?.detail??tour?.detail(frame)
  if((state?.molecular?.weight??0)>.5||here==='binding'||activeReference(frame))
    return molecularAnswer('what do the colours mean',frame,state)
  if(discs.test(text)&&here&&['plasma','infusion','leukocyte','sinusoid','capillary','glomerulus','barrier','blood'].includes(here))
    return 'The red discs represent red blood cells carried by the plasma. Their motion illustrates the flow direction.'
  if(discs.test(text))return
  if(tour)return 'Gold tracks '+tour.substance+'. Violet tracks its breakdown products. The dots illustrate transport. Each dot can stand for many molecules.'
  if(!state)return
  if(state.axis)return 'The tracers follow the selected serum signal. Density is relative and the study has no measurements for individual vessels.'
  if(state.medicine){
    const {label,product}=state.medicine
    return 'Gold tracks '+label+'. '+(product?'Violet tracks '+product+'. ':'')+'Each marker represents transport, with no fixed number of molecules per dot.'
  }
  if(state.mode==='nutrition'&&state.colorant){
    if(state.visit?.effect==='nutrients')return 'Gold marks carbohydrate and protein uptake on the way to the liver. '+
      (state.colorant.products?'Violet tracks meal-derived fat in blood. ':'')+'The markers illustrate the route.'
    const signals=state.visit?.effect==='meal'?'Gold tracks glucose and violet tracks insulin.':'Gold tracks the sodium signal.'
    return signals+' The blood markers illustrate relative levels.'
  }
  if(state.exposure){
    const {channel,labels,products}=state.exposure
    const {main,product}=tracerChannels(labels,channel==='second',frame.signal)
    if(!main||state.colorant?.unavailable)return 'There is no usable blood concentration at this time. The marks illustrate the pathway.'
    const other=products?'combined breakdown products':product?.label
    const gold=main.label.toLowerCase().includes('concentration')?event.name+' · '+main.label:main.label
    return 'Gold · '+gold+'. '+(other?'Violet · '+other+'. ':'')+'Marker density shows relative levels. The dots have no fixed molecule count.'
  }
  if(here==='alveolus'||state.cue.startsWith('Alveolus'))return 'Cyan tracks oxygen and amber tracks carbon dioxide across the air sac wall.'
  return state.detail
}
