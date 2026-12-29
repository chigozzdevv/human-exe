import { type RecordedEvent } from '#events'
import type { Frame } from '#player'
import type { Observation } from '../simulation/activity.ts'
import type { Role } from '../simulation/exposure/path.ts'
import type { Exposure } from '../simulation/exposure/index.ts'
import type { Medicine } from '../simulation/medicine/index.ts'
import { tissueAmounts } from './balance.ts'

const decimal=(n:number)=>Number(n.toPrecision(4)).toString()
const compartments:Role[]=['stomach','gut','wall','portal','plasma','arterial','liver','brain','csf','kidney','cell','muscle','fat',
  'second','product','secondary','tertiary','pending','peripheral','removed']
const sites:Record<string,Role[]>={
  brain:['brain','csf'],csf:['csf'],heart:['heart'],lungs:['lungs'],liver:['liver','productLiver'],kidney:['kidney'],
  portal:['portal'],stomach:['stomach','ph'],gut:['gut','jejunum','ileum','wall'],muscle:['muscle'],skin:['skin'],
  blood:['plasma','arterial','glucose','insulin','lipid','amino','second','product'],fat:['fat'],leukocyte:['cell'],
  bowel:['colon'],spleen:['spleen'],pancreas:[],
}
const missing='This run has no separate reading for that location.'
const kinds:Partial<Record<NonNullable<Exposure['spec']['process']>,string>>={
  pain:'a pain score',acid:'gastric pH',ldl:'blood lipids',sugar:'the blood response',urine:'a urinary ratio',
  amino:'amino acids in blood',lipid:'lipids in blood',
}

function readings(d:Exposure,frame:Frame,site?:string){
  const keys=site?sites[site]:compartments
  const endpoint=d.spec.process&&kinds[d.spec.process]
  const available=Object.keys(d.labels) as Role[]
  const chosen=(site?keys:keys.concat(available)).filter(k=>d.labels[k])
  const focus=chosen.find(k=>d.labels[k]!.key===frame.signal)
  const fields=[...new Set(focus?[focus,...chosen]:chosen)]
  const time=decimal(frame.sampled)+' '+frame.run.unit
  const text=fields.slice(0,4).map(k=>{
    const f=d.labels[k]!
    const n=frame.values[f.key]
    return f.label+' '+(n==null?'unavailable':decimal(n)+' '+f.unit)
  }).join(' · ')
  const limit=endpoint?' The series tracks '+endpoint+'. It cannot locate the entire intake.':
    d.spec.process==='relative'?' Each series is relative to its own peak.':
    site==='brain'&&!d.labels.brain&&d.labels.csf?' This is fluid, separate from brain tissue.':
    !site&&fields.length===1&&fields[0]==='plasma'?' No organ concentrations are available.':''
  const result=text?(d.model?'Model':'Sample')+' at '+time+' · '+text+'.'+limit:missing+limit
  return {result,available:fields.length>0}
}

function medicine(m:Medicine,site?:string){
  const v=m.at
  if(!m.introduced)return 'The model starts '+m.label.toLowerCase()+' at '+m.before+' s. The current time is '+decimal(m.stamp)+' s.'
  const oral=m.route==='oral'
  const fields:Record<string,string[]>={
    blood:oral?['venous','arterial','met.venous']:['plasma','venous','arterial'],
    brain:['brain'],heart:['heart'],liver:['liver','met.liver'],portal:['portal','met.portal'],spleen:['spleen'],
    kidney:oral?['kidney','met.kidney']:['kidneyL','kidneyR'],lungs:oral?['lung','met.lung']:['lungL','lungR'],
    muscle:['muscle'],gut:['gut','met.gut'],
  }
  const names:Record<string,string>={kidneyL:'left kidney',kidneyR:'right kidney',lungL:'left lung',lungR:'right lung'}
  const keys=site?(fields[site]??[]):oral?['portal','venous','met.venous']:['plasma','arterial','venous']
  const values=keys.filter(k=>v[k]!=null).map(k=>{
    const name=k.replace('met.','')
    const what=k.startsWith('met.')?m.product+' ':''
    return what+(names[name]??name)+' '+decimal(v[k])+' '+m.unit
  })
  if(!values.length)return missing
  const at='At '+decimal(m.stamp)+' s the '+m.label.toLowerCase()+' model gives '+values.join(' · ')+'.'
  return at+(site&&site!=='blood'?' These are vascular samples.':'')
}

export const tissues = Object.keys(sites)

export function location(event:RecordedEvent,frame:Frame,o:Observation,site?:string,subject?:string,signal?:string){
  const inventory=o.exposure?.amounts
  const product=inventory?.species.slice(1).find(s=>s.name===subject)
  if(o.axis){
    if(site&&!['blood','serum'].includes(site))return missing
    const id=signal
    const state=id?event.depiction!.sample({...frame,signal:id}).axis!:o.axis
    return 'Study serum · '+state.summary+'. '+state.qualifier
  }
  if(site&&!Object.hasOwn(sites,site))return missing
  if(o.medicine)return medicine(o.medicine,site)
  if(o.exposure){
    const {result,available}=readings(o.exposure,frame,site)
    if(!inventory||!site)return product?missing:result
    if(!product&&inventory.species.length===1&&available&&!inventory.contents.some(a=>a.site===site))return result
    const local=tissueAmounts(inventory,site,product&&subject?.toLowerCase())
    if(!local)return product?missing:result
    const measured=sites[site].some(role=>o.exposure!.labels[role]?.unit.includes('/'))
    const lead=product||!measured?'Model at '+decimal(frame.sampled)+' '+frame.run.unit+' · ':result+' '
    const note=o.exposure.spec.amountLimits?.[site]
    return lead+local+(note?' '+note:'')
  }
  const serving=o.gut?.serving
  if(serving&&!site) {
    const {carb,protein,fat}=serving
    return 'At '+decimal(frame.source)+' min the model has '+decimal(serving.gastric)+' g in the stomach. '+
      decimal(carb.appeared)+' g of carbohydrate and '+decimal(protein.appeared)+' g of protein equivalents have appeared. '+
      decimal(fat.plasma)+' g of fat equivalents are in plasma.'
  }
  if(o.mode==='nutrition'&&(site==null||site==='stomach'||site==='gut')) {
    const liquid=o.gut?.water,chyme=o.gut?.chyme
    const amounts=[liquid!=null&&site!=='gut'?'Stomach water '+decimal(liquid)+' mL':'',
      chyme!=null&&site!=='stomach'?'Intestinal contents '+decimal(chyme)+' mL':''].filter(Boolean)
    if(amounts.length)return amounts.join(' · ')+'. These volumes include the contents already present.'
  }
  return site?missing:o.detail
}
