import { engine } from '../engine.ts'
import { interval } from '../measure.ts'
import { series } from '../regional.ts'
import { swallow } from '../oral.ts'
import type { Track } from '../types.ts'
import { composition,serving,credit,type Portion,type Serving } from './composition.ts'

const width=21
const schedule=()=>{
  const {sips,intervalSeconds,transitSeconds}=serving
  const ptr=engine.digestion(sips,intervalSeconds,transitSeconds)
  const size=engine.digestion_length()
  if(!ptr||size%width||size<2*width)throw RangeError('Unavailable meal schedule')
  const data=new Float64Array(engine.memory.buffer,ptr,size).slice()
  const times=Array.from({length:size/width},(_,i)=>data[i*width])
  if(times[0]!==0||times.at(-1)!==8*3600||times.some((v,i)=>i&&v<=times[i-1])||
    data.some(v=>!Number.isFinite(v)||v<0))throw Error('Invalid nutrient transfer')
  const read=(t:number)=>{
    if(!(t>=0&&t<=times.at(-1)!))throw RangeError('Outside meal clock')
    const i=interval(times,t)
    const a=i*width
    const scale=t>times[i]?(t-times[i])/(times[i+1]-times[i]):0
    return (col:number)=>scale?data[a+col]+scale*(data[a+width+col]-data[a+col]):data[a+col]
  }
  const peak=(col:number)=>times.reduce((value,_,i)=>Math.max(data[i*width+col],value),0)
  const plasma=peak(15)
  const circulation=series(times,times.map((_,i)=>data[i*width+15]/plasma))
  const supplied=series(times,times.map((_,i)=>(data[i*width+15]+data[i*width+16])/plasma))
  return {read,circulation,supplied,peak:{carb:peak(6),protein:peak(10),lipid:peak(17),plasma}}
}
let cache:ReturnType<typeof schedule>|undefined
const current=()=>cache??=schedule()

export function lipidTransfer() {
  const {circulation,supplied}=current()
  return {circulation,supplied}
}

export function mealTransit(seconds:number,component:'carbohydrate'|'protein'|'fat') {
  if(seconds>time.at(-1)!*60)return {gastric:0,lumen:0,outflow:0}
  const {read,peak}=current()
  const at=read(seconds)
  const [index,flow,rate,max]=component==='fat'?[11,20,17,peak.lipid]:
    component==='protein'?[7,19,10,peak.protein]:[2,18,6,peak.carb]
  return {gastric:at(index),lumen:at(index+1),outflow:at(flow)*serving.drinkMl,appearance:at(rate)/max}
}

export function nutrientAt(food:Serving,seconds:number) {
  const {carb,protein,fat}=food
  const {read,peak}=current()
  const at=read(seconds)
  const {cup,throat,boluses}=swallow(serving,seconds)
  const pending=(cup+throat)
  const meal=serving.grams
  const gastric=at(2)*(meal-protein-fat)+at(7)*protein+at(11)*fat
  const stomach=at(2)*carb+at(7)*protein+at(11)*fat
  const lumen=at(3)*carb+at(8)*protein
  const outflow=(meal-protein-fat)*at(18)+protein*at(19)+fat*at(20)
  return {
    seconds,food,boluses,serving,waiting:cup*meal,throat:throat*meal,delivered:at(1),gastric,stomach,lumen,outflow,
    carb:{dose:carb,pending:carb*pending,stomach:carb*at(2),gut:carb*at(3),appeared:carb*at(4),
      other:carb*at(5),rate:carb*at(6),relative:at(6)/peak.carb},
    protein:{dose:protein,pending:protein*pending,stomach:protein*at(7),gut:protein*at(8),
      appeared:protein*at(9),rate:protein*at(10),relative:at(10)/peak.protein},
    fat:{dose:fat,pending:fat*pending,stomach:fat*at(11),intestinal:fat*at(12),stored:fat*at(13),
      packaged:fat*at(14),plasma:fat*at(15),used:fat*at(16),rate:fat*at(17),
      relative:at(17)/peak.lipid,circulating:at(15)/peak.plasma},
  }
}

export type Nutrients=ReturnType<typeof nutrientAt>
const time=[...Array.from({length:80},(_,i)=>i/60),...Array.from({length:479},(_,i)=>i+2)]
const field=(name:string,unit:string,data:Nutrients[],columns:Record<string,(m:Nutrients)=>number>)=>({
  name,unit,series:Object.entries(columns).map(([title,pick])=>({name:title,values:data.map(pick)})),
})
function run(portion:Portion):Track {
  const item=composition(portion)
  const data=time.map(t=>nutrientAt(item,t*60))
  return {title:portion.title+' · '+serving.grams+' g',kind:'Nutrient model',clock:'minutes',time:time.slice(),
    credit,scenario:'Digestion',
    note:'Food composition drives the estimated appearance of nutrient equivalents over eight hours. The same reference rates apply across foods. The volume and bite schedule are illustrative.',
    groups:[
      field('Carbohydrate','g',data,{'Pending':m=>m.carb.pending,'Gastric':m=>m.carb.stomach,
        'Intestine':m=>m.carb.gut,'Appeared':m=>m.carb.appeared,'Unrecovered':m=>m.carb.other}),
      field('Protein equivalents','g',data,{'Pending':m=>m.protein.pending,'Gastric':m=>m.protein.stomach,
        'Intestine':m=>m.protein.gut,'Transferred':m=>m.protein.appeared}),
      field('Fat equivalents','g',data,{'Pending':m=>m.fat.pending,'Gastric':m=>m.fat.stomach,
        'Enterocytes':m=>m.fat.intestinal,'Storage':m=>m.fat.stored,'Packaging':m=>m.fat.packaged,
        'Plasma':m=>m.fat.plasma,'Removed':m=>m.fat.used}),
      field('Transfer','mg/min',data,{'Carbohydrate':m=>m.carb.rate*1000,'Protein equivalents':m=>m.protein.rate*1000,
        'Fat equivalents':m=>m.fat.rate*1000}),
    ]}
}
export function meals(variants?:Portion[]):Track[] {
  if(!variants?.length)throw Error('No food portions')
  return variants.map(run)
}
