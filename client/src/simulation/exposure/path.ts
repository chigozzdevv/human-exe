import { routeClips } from '../../player/transit.ts'
import intervals from '../../../../data/parameters/intervals.json' with {type:'json'}
import { profile } from '../oral.ts'
import { serving as meal } from '../food/composition.ts'
import { itinerary,names,type Site } from '../itinerary.ts'
import type { Timing } from '../measure.ts'
import type { RecordedRun } from '../types.ts'

const entries={
  tablet:['swallow','stomach','gut'],capsule:['swallow','stomach','gut'],enteric:['swallow','stomach','gut'],
  granules:['swallow','stomach','gut'],
  liquid:['swallow','stomach','gut'],meal:['swallow','stomach','gut'],chewable:['swallow','stomach','gut'],
  injection:['skin'],patch:['skin'],buccal:['mouth'],infusion:['infusion'],inhaled:['mouth','trachea','airway','alveolus'],
  study:[],
} satisfies Record<string,Site[]>
export type Route=keyof typeof entries
export type Role='plasma'|'glucose'|'insulin'|'amino'|'lipid'|'other'|'product'|'secondary'|'second'|'tertiary'|'input'|'otherInput'|
  'score'|'ph'|'inhibition'|'inr'|'clamp'|'pending'|'peripheral'|'removed'|'arterial'|'portal'|'wall'|'stomach'|'gut'|'jejunum'|
  'ileum'|'colon'|'liver'|'kidney'|'lungs'|'heart'|'brain'|'csf'|'muscle'|'skin'|'fat'|'lean'|'spleen'|'renal'|'hepatic'|
  'urine'|'cell'|'productLiver'
type Process='pain'|'sugar'|'acid'|'amino'|'lipid'|'ldl'|'composition'|'urine'|'clamp'|'relative'|'coagulation'|
  'combination'|'oxidation'|'immune'|'platelet'
export interface Pathway {
  route:Route
  areas:Site[]
  signals:Partial<Record<Role,string>>
  vessels?:{parent:Record<string,string>,product?:Record<string,string>}
  arms?:Partial<Record<Role,string>>[]
  coated?:boolean
  binding?:string
  primary?:string
  release?:string
  turnover?:string
  amountLimits?:Record<string,string>
  process?:Process
}
export const ingested=(route:Route)=>entries[route].some(p=>p==='swallow')
const scale={seconds:1,minutes:60,hours:3600,days:86400}
export const serving=(route:Route)=>route==='meal'?meal:profile.carrier

export function secondsPerUnit(run:RecordedRun) {
  if(run.clock!=='percent')return scale[run.clock]
  const name=run.track.case
  if(!name||run.track.version!==intervals.version||!Object.hasOwn(intervals.minutes,name))
    throw Error('Missing reference duration for '+run.track.title)
  return intervals.minutes[name as keyof typeof intervals.minutes]*60/100
}

const weight:Partial<Record<Site,number>>={
  swallow:1.43,stomach:1.51,gut:1.03,absorption:1.8,portal:.92,artery:.88,lacteal:1.72,
  lipoprotein:2.67,binding:2.42,plasma:2.22,leukocyte:3.1,sinusoid:1.9,skin:3.2,infusion:1.88,mouth:1.32,alveolus:1.91,
  adipose:1.59,islet:1.85,barrier:2.15,gland:2.3,duct:1.48,lymph:1.68,csf:1.48,
}
export function journey(run:RecordedRun,spec:Pathway,peak:number) {
  const {route,areas}=spec
  if(!Object.hasOwn(entries,route)||!areas.length)throw RangeError('Invalid route for '+run.track.title)
  const sites:Site[]=[...entries[route],...areas]
  const {step,places,sections,select,stops}=itinerary()
  const total=sites.reduce((v,s)=>v+(weight[s]??1.25),0)
  step('body',.038)
  for(const site of sites) {
    if(!Object.hasOwn(names,site)||Object.hasOwn(places,site))throw Error('Invalid step '+site)
    step(site,stops.at(-1)!.to+(weight[site]??1.25)/total*.88)
  }
  step('body',1)
  delete sections.body
  const {start,horizon}=run
  const end=horizon-start
  const beginning=ingested(route)
  const unit=secondsPerUnit(run)
  const points:[number,number][]=[[0,start]]
  if(beginning&&unit) {
    const seconds=(v:number)=>v/unit
    const sip=seconds(serving(route).transitSeconds+.75)
    const first=Math.max(seconds(150),Math.min(peak-start,seconds(180*60),end*.67))
    const middle=(site:string)=>sections[site][0]+(sections[site][1]-sections[site][0])*.63
    points.push([sections.swallow[0],start+seconds(.053)],[sections.swallow[1],start+sip],
      [sections.stomach[1],start+Math.min(first*.233,seconds(580))],
      [sections.gut[1],start+first*.494])
    const main=sections.plasma?'plasma':sections.leukocyte?'leukocyte':sections.brain?'brain':sections.heart?'heart':'portal'
    const focus=middle(main)
    const absorption=sections.absorption??sections.lacteal
    if(absorption&&absorption[1]<focus-.06)points.push([absorption[1],start+first*.738])
    points.push([focus,start+first])
    if(focus<.71&&peak>start+first+seconds(60)&&peak<start+end*.84)points.push([.815,peak])
  } else if(route!=='study'&&peak>start&&peak<horizon) {
    const endEntry=sections[entries[route].at(-1)!][1]
    const atPeak=spec.process==='relative'?sections.brain[1]:Math.max(.59,endEntry+.134)
    if(atPeak<.9)points.push([endEntry,start+(peak-start)*.423],[atPeak,peak])
  }
  points.push([1,horizon])
  for(const [i,[u,t]] of points.entries()){
    if(!Number.isFinite(u+t)||i&&(t<=points[i-1][1]||u<=points[i-1][0]))throw RangeError('Invalid timing '+run.track.title)
  }
  const clips=routeClips(stops,spec.process??'distribution')
  return {select,places,sections,stops,clips,timing:points as Timing}
}
