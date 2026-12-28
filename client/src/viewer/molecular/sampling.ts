import { cerebralBed,plasmaPort,samplingPoint } from '../medicine/circuit.ts'
import type { VascularModel } from '../flow/routes.ts'
import type { Snapshot } from './inspection.ts'

type Port=ReturnType<typeof samplingPoint>
export type SampleSite={organ:string,blood:false}|{organ:string,blood:true,port:Port|((net:VascularModel)=>Port)}

const tissue=(organ:string):SampleSite=>({organ,blood:false})
const blood=(organ:string,port:Port|((net:VascularModel)=>Port)):SampleSite=>({organ,blood:true,port})

export function samplePort(site:SampleSite|undefined,net:VascularModel){
  if(site?.blood)return typeof site.port==='function'?site.port(net):site.port
}

const muscle=blood('quadriceps_l',net=>{
  const {branch,t}=net.muscles.find(v=>!v.arm&&v.side==='l')!.supply
  return samplingPoint(branch.from,branch.to,t)
})

const arm=blood('plasma',plasmaPort('plasma'))
const arterial=blood('aorta',samplingPoint('root','arch'))
const portal=blood('liver',samplingPoint('portal','liver'))
const hepatic=blood('liver',samplingPoint('hepatic','ivc'))
const venous=blood('vena_cava_inferior',samplingPoint('ivc','ra'))
const kidney=blood('kidney_l',samplingPoint('lKidney','lHilum'))
const lung=blood('lung_l',samplingPoint('lLung','lAlveoli'))

const regions:Record<string,SampleSite>={
  plasma:arm,venous,secondary:venous,arterial,portal,hepatic,
  brain:blood('brain',cerebralBed),heart:blood('heart',samplingPoint('coronary','sinus')),
  liver:blood('liver',samplingPoint('liver','hepatic')),
  gut:blood('small_intestine',samplingPoint('bowel','gut')),
  spleen:blood('spleen',samplingPoint('spleen','splenic')),
  muscle,other:blood('forearm_muscles_l',samplingPoint('lSub','lHand',.74)),
  kidney,kidneyL:kidney,kidneyR:blood('kidney_r',samplingPoint('rKidney','rHilum')),
  lung,lungL:lung,lungR:blood('lung_r',samplingPoint('rLung','rAlveoli')),
  interstitialL:tissue('kidney_l'),interstitialR:tissue('kidney_r'),
  tubuleL:tissue('kidney_l'),tubuleR:tissue('kidney_r'),
  'air.mouth':tissue('tongue'),'air.trachea':tissue('trachea'),
  'air.airwayL':tissue('lung_l'),'air.airwayR':tissue('lung_r'),
  'air.alveoliL':tissue('lung_l'),'air.alveoliR':tissue('lung_r'),
}

// A pooled venous signal uses one representative branch of the measured drainage bed.
const drainage:Record<string,SampleSite>={
  lv:arterial,ra:blood('heart',samplingPoint('ra','rv')),portal,hepatic,
  gut:blood('small_intestine',samplingPoint('gut','portal')),
  splenic:blood('spleen',samplingPoint('splenic','portal')),
  lDrain:blood('brain',samplingPoint('lDrain','lConfluence',.12)),
  rDrain:blood('brain',samplingPoint('rDrain','rConfluence',.12)),
  lHilum:blood('kidney_l',samplingPoint('lHilum','lGonadReturn')),
  rHilum:blood('kidney_r',samplingPoint('rHilum','renalReturn')),
  sinus:blood('heart',samplingPoint('sinus','ra')),
  lAlveoli:blood('lung_l',samplingPoint('lAlveoli','la')),
  rAlveoli:blood('lung_r',samplingPoint('rAlveoli','la')),
}
const signals:Record<string,SampleSite>={
  arterial,portal,brain:tissue('brain'),csf:tissue('brain'),liver:tissue('liver'),productLiver:tissue('liver'),
  muscle:tissue('quadriceps_l'),fat:tissue('quadriceps_l'),cell:tissue('plasma'),
}

export function sampleSite({frame,observation,tracer}:Snapshot){
  const key=frame.volume?.key
  if(!key)return
  if(key.startsWith('region.'))return regions[key.slice(7).replace(/^met\./,'')]
  const pathway=observation?.exposure?.spec
  for(const series of Object.values(pathway?.vessels??{})){
    const node=Object.keys(series).find(k=>series[k]===key)
    if(node)return drainage[node]
  }
  for(const [role,field]of Object.entries(pathway?.signals??{})){
    if(field===key&&Object.hasOwn(signals,role))return signals[role]
  }
  if(tracer&&(key==='plasma'||key==='primaryPlasma'))return arterial
  return arm
}
