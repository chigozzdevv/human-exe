import { swallow,profile } from '../oral.ts'
import type { Contents } from '../nutrition.ts'
import { mealTransit } from '../food/kernel.ts'
import { serving as portion,ingested,type Pathway } from './path.ts'
import type { Readout } from './signals.ts'

const unit=(x:number)=>Math.max(0,Math.min(1,x))
const {carrier,serving:water}=profile
const empty=Math.LN2/(water.emptyingMinutes*60)
const absorb=Math.LN2/(water.liquidMinutes*60)
const mix=empty+Math.LN2/water.mixingSeconds
export interface Swallowed extends ReturnType<typeof swallow>{
  seconds:number
  serving:ReturnType<typeof portion>
  outflow:number
  liquid:boolean
  granules?:number
  capsule:boolean
  coating?:{pellets:number,dissolved:number}
  position:number
  transit:number
  solidity:number
  intestinal:number
  gate:number
  moved:number
  fresh:number
  lumen:number
}

// Integrate each one-second sip over the same two liquid compartments as the drink model.
export function fluid(s:Parameters<typeof swallow>[0],seconds:number) {
  let gastric=0,lumen=0,fresh=0
  for(let i=0;i<s.sips;i++) {
    const age=seconds-s.transitSeconds-i*s.intervalSeconds
    if(age<=0)break
    const span=Math.min(1,age)
    const retained=(k:number)=>Math.exp(-k*(age-span))*-Math.expm1(-k*span)/k
    const left=retained(empty)
    gastric+=left
    lumen+=empty*(left-retained(absorb))/(absorb-empty)
    fresh+=retained(mix)
  }
  return {gastric:gastric/s.sips,lumen:Math.max(0,lumen/s.sips),fresh:fresh/s.sips,
    outflow:gastric*empty*60*s.drinkMl/s.sips}
}

type Delivery=Pick<Readout,'elapsed'|'strength'|'absorption'|'release'>
type Form=Pick<Pathway,'route'|'process'|'coated'>
export function delivery(spec:Form,read:Delivery,solid?:number):Contents|undefined {
  const {route,process}=spec
  const drinking=ingested(route)
  if(!drinking&&process!=='acid'&&route!=='buccal')return
  const {strength:v,elapsed:seconds}=read
  const meal=route==='meal'
  const serving=portion(route)
  const movement=swallow(serving,seconds)
  const received=drinking?unit(1-movement.cup-movement.throat):0
  const transit=seconds-serving.transitSeconds-.5
  const position=unit((seconds-.5)/serving.transitSeconds)
  const granules=route==='granules'
  const liquid=route==='liquid'||route==='chewable'||granules||meal
  const capsule=route==='capsule'
  const lag=route==='enteric'||spec.coated?carrier.coatingSeconds:0
  const solidity=liquid?0:solid??Math.exp(-Math.max(0,transit-lag)/carrier.fragmentSeconds)
  const water=fluid(serving,seconds)
  const food=meal?mealTransit(seconds,process==='lipid'?'fat':process==='amino'?'protein':'carbohydrate'):undefined
  const state=food??water
  const held=drinking?Math.min(received,state.gastric):0
  const moved=(received-held)*serving.drinkMl
  const chyme=Math.min(moved,state.lumen*serving.drinkMl)
  const released=read.release!=null?1-read.release:v.pending
  const remaining=v.gut??released
  const release=granules?1-Math.exp(-Math.max(0,transit)/carrier.fragmentSeconds):1-solidity
  const lumen=unit(v.gut??(remaining??unit(chyme/5))*release)
  const oral:Swallowed|undefined=drinking?{...movement,seconds,serving,liquid,capsule,solidity,position,
    transit,moved,gate:solid==null?unit(transit/carrier.outletSeconds):0,
    intestinal:unit((transit-carrier.outletSeconds)/(carrier.intestinalHours*3600)),outflow:state.outflow,fresh:water.fresh*serving.drinkMl,lumen}:undefined
  if(oral&&granules)oral.granules=held
  const uptake=read.absorption??v.wall??food?.appearance??lumen
  return {
    meal,water:held*serving.drinkMl+carrier.initialMl,chyme:drinking?chyme:null,moved,oral,
    absorption:drinking?uptake:undefined,glucose:v.glucose??undefined,insulin:v.insulin??undefined,
    carbohydrate:process==='sugar'?held:0,fat:process==='lipid'?held:0,protein:process==='amino'?held:0,
  }
}
