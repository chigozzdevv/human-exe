import type { Frame } from '#player'
import { registerPassages } from '../player/transit.ts'
import { boundaries,distribute,field,series } from './regional.ts'
import type { Depiction,Observation } from './activity.ts'
import { itinerary } from './itinerary.ts'
import { fractionAt,type Timing } from './measure.ts'
import { readings,type Physiology } from './physiology.ts'
import { response } from './respiration.ts'
import type { RecordedRun } from './types.ts'

export function contents(f:Physiology) {
  const {at,initial,maximum}=f
  const meal=at.insulin!=null
  const absorption=at.absorption==null?undefined:at.absorption/maximum.absorption
  const moved=at.chyme==null?undefined:at.chyme+at.absorptionTotal!
  const glucose=at.glucose==null?undefined:at.glucose/maximum.glucose
  const insulin=at.insulin==null?undefined:at.insulin/maximum.insulin
  const relative=(name:string)=>at[name]==null?undefined:at[name]/initial[name]!
  return {
    meal,water:at.water,chyme:at.chyme,absorption,moved,glucose,insulin,
    carbohydrate:relative('carbohydrate'),fat:relative('fat'),protein:relative('protein'),
  }
}
export type Contents=ReturnType<typeof contents>&{serving?:import('./food/kernel.ts').Nutrients,oral?:import('./exposure/intake.ts').Swallowed}

export function filtration({at}:Physiology) {
  const bilateral=at.left!=null&&at.right!=null
  const sides=bilateral?{
    L:{ml:at.leftTotal!,rate:at.left!},
    R:{ml:at.rightTotal!,rate:at.right!},
  }:undefined
  return {sides,ml:at.urineTotal!,production:at.urine!,filtered:at.filtered!,bladderSodium:at.stored,
    reabsorption:at.sodiumReabsorption,tubule:at.tubuleLeft,voided:at.voidTotal}
}
export type Filtration=ReturnType<typeof filtration>

function mealReading(site:string,{at}:Physiology) {
  const glucose=at.glucose!.toFixed(1)+' mg/dL',insulin=at.insulin!.toFixed(3)+' µg/L'
  const summary='Blood glucose is '+glucose+' and insulin is '+insulin+'.'
  const sugar=at.intestinal!.toFixed(1)+' mg/dL'
  switch(site) {
    case 'stomach':{
      const mass=(key:string)=>at[key]==null?'unavailable':at[key]!.toFixed(1)+' g'
      const current=at.carbohydrate==null?'Stomach':mass('carbohydrate')+' carbohydrate'
      return [current,'The meal begins in the stomach. Carbohydrate '+mass('carbohydrate')+', protein '+mass('protein')+' and fat '+mass('fat')+'. The pool shows recorded water only. Missing readings stay blank.']
    }
    case 'gut':
      return ['Intestine · '+Math.round(at.chyme!)+' mL','The small intestine holds '+at.chyme!.toFixed(1)+' mL of chyme. The fluid distribution along its folds is illustrative. Local blood glucose is '+sugar+'.']
    case 'absorption':
      return ['Water uptake · '+at.absorption!.toFixed(1)+' mL/min','This villus shows the direction of water transfer. The rate covers the whole intestine. Blood glucose in the intestinal vessels is '+sugar+'.']
    case 'portal':
      return ['Intestinal blood · '+sugar,'Blood drains toward the liver. The intestinal glucose reading is '+sugar+'. Pulse gives no separate portal concentration. Gold represents glucose and violet represents insulin.']
    case 'pancreas':
    case 'islet':
      return [site==='islet'?'Insulin · '+insulin:'Pancreas · '+glucose,summary+' The recorded insulin synthesis rate is '+Math.round(at.synthesis!)+' pmol/min. The moving granules illustrate release by beta cells. Pulse gives no individual cell secretion rate.']
    default:return ['Glucose · '+glucose,summary+' Gold represents glucose and violet represents insulin. The values cover the whole bloodstream.']
  }
}

function fluidReading(site:string,{at,initial}:Physiology) {
  const extreme=initial.salt!>1
  const prefix=extreme?'This extreme sodium challenge is a simulation only. Do not reproduce it. ':''
  const blood='Blood volume is '+at.blood!.toFixed(2)+' L and blood sodium is '+at.sodium!.toFixed(2)+' g/L.'
  const renal='Both kidneys together filter '+Math.round(at.filtered!)+' mL/min and produce '+at.urine!.toFixed(2)+' mL/min of urine.'
  let cue='Blood sodium · '+at.sodium!.toFixed(2)+' g/L'
  let detail=blood+' Gold follows systemic sodium. The recording gives no individual vessel concentrations.'
  switch(site){
    case 'stomach':
      cue=at.water==null?'Stomach · No reading':Math.round(at.water)+' mL water'
      if(extreme)cue='Extreme sodium challenge'
      detail=at.water==null?'The stomach measurement has ended. '+blood:'The run starts with liquid in the stomach. The measured volume here is '+at.water.toFixed(1)+' mL, including existing fluid. The recording gives no intestinal uptake rate.'
      break
    case 'heart':
      cue='Blood volume · '+at.blood!.toFixed(2)+' L'
      detail=blood+' Heart rate is '+Math.round(at.rate!)+' bpm. The valves show a reference cycle.'
      break
    case 'kidney':
      cue='Renal blood flow · '+at.renal!.toFixed(2)+' L/min'
      detail='Both kidneys receive '+at.renal!.toFixed(2)+' L of blood each minute. '+renal
      break
    case 'glomerulus':
      cue='Filtration · '+Math.round(at.filtered!)+' mL/min'
      detail=renal+' The capillary tuft shows filtration into the surrounding space. The local flow is representative.'
      break
    case 'tubule':
      cue='Tubule · '+at.tubuleLeft!.toFixed(1)+' g/L sodium'
      detail='Sodium in the left tubules is '+at.tubuleLeft!.toFixed(2)+' g/L. The model reports '+(at.sodiumReabsorption!/1.44).toFixed(1)+' mg/min reabsorbed across both kidneys. The close-up shows the direction of transfer.'
      break
    case 'ureter':
      cue='Left ureter · '+at.left!.toFixed(2)+' mL/min'
      detail='Recorded inflow is '+at.left!.toFixed(2)+' mL/min on the left and '+at.right!.toFixed(2)+' mL/min on the right. The traces advance by cumulative inflow on each side.'
      break
    case 'bladder':
      cue='Urine produced · '+at.urineTotal!.toFixed(1)+' mL'
      detail='The bladder sodium concentration is '+at.stored!.toFixed(2)+' g/L. Since the start, '+at.urineTotal!.toFixed(2)+' mL of urine was produced and '+at.voidTotal!.toFixed(2)+' mL voided. The initial bladder volume is unknown.'
      break
  }
  return [cue,prefix+detail]
}

export function nutrition(run:RecordedRun,file:string,id:string,index:number):Depiction {
  const {sample:read,profile,source}=readings(run,file,id,index)
  const meal=!!profile.series.synthesis
  const {step,select,sections,places,stops}=itinerary()
  if(meal){
    step('stomach',.178)
    step('gut',.286)
    step('absorption',.422)
    step('portal',.524)
    step('pancreas',.635)
    step('islet',.832)
    step('heart',.927)
  }else{
    step('stomach',.215)
    step('heart',.32)
    step('pressure',.418)
    step('kidney',.515)
    step('glomerulus',.65)
    step('tubule',.788)
    step('ureter',.868)
    step('bladder',.949)
  }
  step('body',1)
  registerPassages(stops,{effect:meal?'meal':'fluid'})
  const timing:Timing=meal?[[0,0],[.18,116],[.51,492],[.715,720],[.795,788],[.9,1160],[1,run.horizon]]:
    [[0,0],[.215,632],[.42,1080],[.78,2460],[1,run.horizon]]
  const drive=response(run,true,profile,timing)
  if(!drive)throw Error('Missing physiology for '+id)
  const channel=(name:string,scale:number)=>series(profile.time,profile.series[name].values.map(v=>v==null?null:v/scale))
  const peak=(key:string)=>Math.max(...profile.series[key].values.map(v=>v??0))
  const glucose=meal?Math.max(peak('glucose'),peak('intestinal')):0
  const systemic=meal?channel('glucose',glucose):channel('sodium',peak('sodium'))
  const local=meal?channel('intestinal',glucose):undefined
  const insulin=meal?channel('insulin',peak('insulin')):undefined
  const gutReturn=(body:Frame['body'])=>boundaries(body,e=>e.from==='gut'?local:e.from==='lv'?systemic:undefined)
  const blood=meal?{female:gutReturn('female'),male:gutReturn('male')}:undefined
  function sample(frame:Frame):Observation {
    const vital=drive!(frame.source)
    const f=read(frame.source)
    const {at,maximum}=f
    const progress=fractionAt(f.t,timing)
    const inspection=frame.inspecting?frame.view:undefined
    const visit={...select(progress,inspection),effect:meal?'meal':'fluid'}
    const [cue,detail]=meal?mealReading(visit.site,f):fluidReading(visit.site,f)
    const gut=contents(f)
    const colorant=field(blood?blood[frame.body](f.t):distribute(frame.body,'gut',systemic,f.t),
      insulin?distribute(frame.body,'splenic',insulin,f.t):undefined)
    const hormone=meal?{organ:'pancreas' as const,activity:at.synthesis!/maximum.synthesis,
      concentration:gut.insulin!,glucose:gut.glucose}:undefined
    vital.measured={saturation:at.saturation!}
    return {vital,progress,inspection,cue,detail,visit,hormone,mode:'nutrition',gut,
      filtration:meal?undefined:filtration(f),physiology:f,colorant}
  }
  return {sample,timing,places,sections,stops,source}
}
