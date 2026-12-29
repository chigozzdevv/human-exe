import { library,terms,type Experience,type RecordedEvent } from '#events'
import type { Frame } from '#player'
import type { Observation } from '../simulation/activity.ts'
import type { Role } from '../simulation/exposure/path.ts'
import type { Exposure } from '../simulation/exposure/index.ts'
import type { Medicine } from '../simulation/medicine/index.ts'
import { tissueAmounts } from './balance.ts'
import { normalize } from './normalize.ts'

const decimal=(n:number)=>Number(n.toPrecision(4)).toString()
const compartments:Role[]=['stomach','gut','wall','portal','plasma','arterial','liver','brain','csf','kidney','cell','muscle','fat',
  'second','product','secondary','tertiary','pending','peripheral','removed']
const sites:Record<string,Role[]>={
  brain:['brain','csf'],csf:['csf'],heart:['heart'],lungs:['lungs'],liver:['liver','productLiver'],kidney:['kidney'],
  portal:['portal'],stomach:['stomach','ph'],gut:['gut','jejunum','ileum','wall'],muscle:['muscle'],skin:['skin'],
  blood:['plasma','arterial','glucose','insulin','lipid','amino','second','product'],fat:['fat'],leukocyte:['cell'],
  bowel:['colon'],spleen:['spleen'],pancreas:[],
}
const alias:Record<string,string>={
  'cerebrospinal fluid':'csf','white blood cells':'leukocyte','portal vein':'portal',intestine:'gut','small intestine':'gut',
  'large intestine':'bowel',kidneys:'kidney',lung:'lungs',plasma:'blood',bloodstream:'blood','adipose tissue':'fat',
  'subcutaneous fat':'fat','fat tissue':'fat',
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
  if(!text)return missing+limit
  return (d.model?'Model':'Sample')+' at '+time+' · '+text+'.'+limit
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

export function currentSubject(event:Experience,subject:string){
  const entry=event.entry??library.get(event.id)
  if(!entry)return false
  const choices=['it','this','the substance','substance',...terms(entry).map(normalize)]
  if(event.journey)choices.push(normalize(event.journey.substance))
  if(entry.category==='Medicines')choices.push('drug','medicine','medication')
  if(entry.category==='Foods and meals')choices.push('meal','food')
  if(event.id.includes('nicotine'))choices.push('nicotine')
  if(event.id.startsWith('thc-'))choices.push('thc')
  return choices.includes(subject)
}

export function location(event:RecordedEvent,text:string,frame:Frame,o:Observation){
  const request=text.replace(/ (?:right )?now$/,'')
  const where=request.match(/^(?:where is|where's|show me where|locate) (?:the )?(.+?)(?: is)?$/)
  const amount=request.replace(/^how much (?:is |remains )?in /,'how much it is in ').match(/^how much(?: of)? (?:the )?(.+?) (?:is |remains |is left )?in (?:the |my )?(.+)$/)
  const subject=where?.[1]??amount?.[1]
  if(!subject)return
  const inventory=o.exposure?.amounts
  const product=inventory?.species.slice(1).find(s=>s.name.toLowerCase()===subject)
  if(!product&&!currentSubject(event,subject))return
  const area=amount?.[2]
  const place=area&&Object.hasOwn(alias,area)?alias[area]:area
  const site=place==='body'?undefined:place
  if(o.axis){
    if(site&&!['blood','serum'].includes(site))return missing
    const fields=frame.run.track?frame.run.fields:[]
    const id=fields.find(f=>normalize(f.name??'')===subject)?.key
    const state=id?event.depiction!.sample({...frame,signal:id}).axis!:o.axis
    return 'Study serum · '+state.summary+'. '+state.qualifier
  }
  if(site&&!Object.hasOwn(sites,site))return missing
  if(o.medicine)return medicine(o.medicine,site)
  if(o.exposure){
    const result=readings(o.exposure,frame,site)
    if(!inventory||!site)return product?missing:result
    if(!product&&inventory.species.length===1&&!result.startsWith(missing)&&!inventory.contents.some(a=>a.site===site))return result
    const local=tissueAmounts(inventory,site,product&&subject)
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
