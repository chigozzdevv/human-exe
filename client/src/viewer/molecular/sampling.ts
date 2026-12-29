import { detail } from '../medicine/camera.ts'
import { cerebralBed,plasmaPort,samplingPoint } from '../medicine/circuit.ts'
import type { Renal } from '../renal/fit.ts'
import type { VascularModel } from '../flow/routes.ts'
import type { Snapshot } from './inspection.ts'

type Port=ReturnType<typeof samplingPoint>
export type Medium='interstitium'|'tubule'|'mouth'|'bronchus'|'alveolus'|'cortical'|'csf'|'hepatic'|'muscle'|'adipose'|'leukocyte'
type Tissue={[K in Medium]:{organ:string,blood:false,medium:K}}[Medium]
export type SampleSite=Tissue|{organ:string,blood:true,port:Port|((net:VascularModel)=>Port)}
type AtlasSite=Extract<Tissue,{medium:'muscle'|'cortical'|'adipose'}>
export type SlideSite=Exclude<SampleSite,AtlasSite>

export function onAtlas(site:SampleSite):site is AtlasSite{
  return !site.blood&&(site.medium==='muscle'||site.medium==='cortical'||site.medium==='adipose')
}

const tissue=(organ:string,medium:Medium):SampleSite=>({organ,blood:false,medium})
const blood=(organ:string,port:Port|((net:VascularModel)=>Port)):SampleSite=>({organ,blood:true,port})

export function samplePort(site:SampleSite|undefined,net:VascularModel){
  if(site&&!site.blood&&site.medium==='leukocyte')return plasmaPort('leukocyte')
  if(site?.blood)return typeof site.port==='function'?site.port(net):site.port
}

export function renalSite(site?:SampleSite,renal?:Renal){
  if(!site||site.blood||site.medium!=='interstitium'&&site.medium!=='tubule')return
  const kidney=renal?.sides.find(k=>site.organ==='kidney_'+k.side)
  if(!kidney)return
  const lumen=site.medium==='tubule'
  return {kidney,lumen,wall:lumen?kidney.wall.ascending:kidney.wall.proximal}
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
  interstitialL:tissue('kidney_l','interstitium'),interstitialR:tissue('kidney_r','interstitium'),
  tubuleL:tissue('kidney_l','tubule'),tubuleR:tissue('kidney_r','tubule'),
  'air.mouth':tissue('tongue','mouth'),'air.trachea':tissue('trachea','bronchus'),
  'air.airwayL':tissue('lung_l','bronchus'),'air.airwayR':tissue('lung_r','bronchus'),
  'air.alveoliL':tissue('lung_l','alveolus'),'air.alveoliR':tissue('lung_r','alveolus'),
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
  arterial,portal,brain:tissue('brain','cortical'),csf:tissue('brain','csf'),
  liver:tissue('liver','hepatic'),productLiver:tissue('liver','hepatic'),
  muscle:tissue('quadriceps_l','muscle'),fat:tissue('quadriceps_l','adipose'),cell:tissue('plasma','leukocyte'),
}

export function visibleSample({frame,observation}:Snapshot,site:SampleSite){
  if(!observation||frame.solute||frame.volume)return
  const visit=observation.visit
  if(visit?.site==='adipose'&&!site.blood&&site.medium==='adipose'&&(visit.locked||visit.phase>=.41&&visit.phase<=.6))return 'adipose'
  const lens=detail(observation.medicine??visit)
  if(!lens||lens.weight!==1)return
  if(lens.site==='barrier'&&!site.blood&&site.medium==='cortical')return 'cortical'
  if(!observation.exposure||observation.axis)return
  if(lens.site==='plasma'&&site===arm)return 'plasma'
  if(lens.site==='leukocyte'&&!site.blood&&site.medium==='leukocyte')return 'leukocyte'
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
