import { registerPassages } from '../../player/transit.ts'
import { composition,type Portion } from './composition.ts'
import { lipidTransfer,nutrientAt,type Nutrients } from './kernel.ts'
import { distribute } from '../regional.ts'
import type { Depiction,Observation } from '../activity.ts'
import { fractionAt,type Timing } from '../measure.ts'
import { itinerary } from '../itinerary.ts'
import type { Contents } from '../nutrition.ts'
import { vitals } from '../vitals.ts'
import { models } from '../circulation.ts'

const timing:Timing=[[0,0],[.026,.001],[.164,6.5/60],[.301,1.4],[.411,22],[.539,41],
  [.654,75],[.761,136],[.887,258],[1,480]]

function content(d:Nutrients):Contents {
  const {grams,drinkMl}=d.serving
  const moved=Math.max(0,(d.delivered-d.gastric/grams)*drinkMl)
  const amount=d.carb.dose+d.protein.dose+d.fat.dose
  return {
    meal:true,water:d.gastric*drinkMl/grams,chyme:Math.min(moved,d.lumen*drinkMl/amount),moved,absorption:d.carb.relative,
    protein:d.protein.dose?d.protein.stomach/d.protein.dose:0,fat:d.fat.dose?d.fat.stomach/d.fat.dose:0,
    carbohydrate:d.carb.stomach/d.carb.dose,
    glucose:undefined,insulin:undefined,serving:d,
  }
}

function focus(site:string,d:Nutrients) {
  const {carb,protein,fat,food}=d
  const rate=(v:number)=>Number((v*1000).toFixed(2))+' mg/min'
  const amount=(v:number)=>Number(v.toFixed(3))+' g'
  const name=food.portion.title
  const prep='The reference uses 100 g of '+name.toLowerCase()+'. '
  const transfer='The reference transfer rates are '+rate(carb.rate)+' for carbohydrate and '+rate(protein.rate)+' for protein equivalents.'
  switch(site){
    case 'swallow':return ['Swallowing',prep+'Each of eight portions travels down the oesophagus as a muscular wave passes behind it. The bite size and timing illustrate one possible sequence.']
    case 'stomach':return [name,prep+'The model has '+amount(carb.stomach)+' of carbohydrate, '+amount(protein.stomach)+' of protein and '+amount(fat.stomach)+' of fat in the stomach. The volume is illustrative.']
    case 'gut':return ['Small intestine',amount(carb.gut)+' of available carbohydrate remains in the intestinal stage. The reference excludes '+amount(food.fiber)+' of dietary fibre. '+transfer]
    case 'absorption':return ['Carbohydrate · '+rate(carb.rate),transfer+' Gold represents entry into intestinal capillaries. The rate covers all villi together.']
    case 'portal':return ['Portal vein',transfer+' Portal blood flows toward the liver. The tracer follows this route up to the liver without estimating a hepatic concentration.']
    case 'liver':return ['Liver',amount(carb.appeared)+' of carbohydrate equivalents have appeared since the first bite. That total is cumulative. It cannot tell us how much is now in the liver or predict blood sugar.']
    case 'lacteal':return ['Fat transfer · '+rate(fat.rate),'Intestinal cells package fat in chylomicrons. Pale particles enter the central lymph vessel in this villus. The release rate covers the entire model, with '+amount(fat.stored)+' in the storage pool.']
    case 'lymph':return ['Lymph node','Lymph carrying fat travels through a representative abdominal lymph node. The path connects the intestinal lacteal with the thoracic duct. Individual channel flow and dwell time are illustrative.']
    case 'duct':return ['Thoracic duct','The duct joins the bloodstream at the left venous angle. The model releases '+rate(fat.rate)+' of fat equivalents. The particles illustrate the path.']
    case 'heart':return ['Plasma fat · '+amount(fat.plasma),'Venous blood returns toward the right heart. The violet tracer reflects '+amount(fat.plasma)+' of meal-derived fat equivalents in the whole plasma compartment.']
    default:return [name,prep+amount(carb.appeared)+' of carbohydrate equivalents have appeared and '+amount(fat.used)+' of fat equivalents have left the plasma pool. The estimates share reference rates across foods.']
  }
}

export function digest(portion:Portion):Depiction {
  const item=composition(portion)
  const {step,select,places,sections,stops}=itinerary()
  step('swallow',.164)
  step('stomach',.301)
  step('gut',.401)
  step('absorption',.526)
  step('portal',.587)
  step('liver',.643)
  step('lacteal',.751)
  step('lymph',.817)
  step('duct',.893)
  step('heart',.954)
  step('body',1)
  registerPassages(stops,{effect:'nutrients'})
  return {timing,places,sections,stops,sample(frame):Observation{
    const progress=fractionAt(frame.source,timing)
    const inspection=frame.inspecting?frame.view:undefined
    const visit={...select(progress,inspection),effect:'nutrients'}
    const d=nutrientAt(item,frame.source*60)
    const [cue,detail]=focus(visit.site,d)
    const circuit=models[frame.body]
    const levels=new Float32Array(circuit.length)
    const {circulation,supplied}=lipidTransfer()
    const lipids=d.fat.dose>0?distribute(frame.body,'lConfluence',circulation,d.seconds,supplied):undefined
    const vein=circuit.find(v=>v.from==='gut')!
    const portal=circuit.find(v=>v.from===vein.to)!
    const uptake=(s:Nutrients)=>(s.carb.rate+s.protein.rate)*60/(item.carb+item.protein)
    levels[vein.index]=uptake(d)
    levels[portal.index]=uptake(nutrientAt(item,Math.max(0,d.seconds-vein.transit)))*vein.flow/portal.flow
    return {vital:vitals(30*progress),progress,inspection,cue,detail,visit,mode:'nutrition',gut:content(d),
      colorant:{levels,products:lipids?.mean,productGradient:lipids?.slope,estimated:true}}
  }}
}
