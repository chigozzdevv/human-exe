import type { Stop,Visit as Stage } from '../simulation/itinerary.ts'

export const inflow=.178
export const pulmonary=.357
export const returning=.541
export const outflow=.649
export const headward=.726
export const sectionExit=.109

export function cellularDepth({view,progress:p,inspecting}:{view:string,progress:number,inspecting:boolean}){
  if(view==='micrograph')return 1
  if(inspecting)return 0
  if(view==='cell')return fraction(p,.434,1)
  if(view==='receptor')return 1
  if(view==='back')return 1-fraction(p,0,.58)
  return 0
}

export function pocketDepth({progress:p}:{progress:number}){
  return ramp(fraction(Math.min(p,1-p),0,sectionExit))
}

export function corticalSite(frame:{view:string,progress:number,inspecting:boolean}){
  if(frame.view==='receptor'&&!frame.inspecting){
    const depth=pocketDepth(frame)
    return depth<.5?'micrograph':depth<1?'surface':'receptor'
  }
  if(cellularDepth(frame)>.8)return 'micrograph'
}

export const transit=[
  ['portal',0],['liver',.066],['hepatic',.143],['ivc',inflow],
  ['ra',.223],['rv',.294],['trunk',pulmonary],
  ['rLung',.426],['rAlveoli',.494],['la',.561],
  ['lv',.612],['root',outflow],['arch',.699],
  ['archL',.718],['lCarotid',.939],['lBrain',1],
] as const

const passages=[
  {end:inflow,place:'portal',label:'Portal vein → liver',action:'Portal blood enters the liver and returns through the hepatic veins.'},
  {end:pulmonary,place:'heart',label:'Right heart → lungs',action:'The right atrium receives returning blood. The right ventricle pumps it into the pulmonary artery.'},
  {end:returning,place:'lungs',label:'Lungs · Gas exchange',action:'Blood takes up oxygen and releases carbon dioxide in the lungs. The tracer follows one branch back to the heart.'},
  {end:outflow,place:'heart',label:'Left heart → aorta',action:'Pulmonary veins feed the left atrium. The left ventricle pumps oxygenated blood into the aorta.'},
  {end:1,place:'blood',label:'Carotid artery → brain',action:'Flow divides at the aortic arch. The camera follows the left carotid artery toward the brain.'},
] as const

export function passageAt(t:number) {
  return passages.find(v=>t<v.end)??passages[passages.length-1]
}

export function intestinalPhase(t:number){
  const u=Math.min(1,Math.max(0,(t-.43)/.57))
  return .31*t+.69*u*u*(3-2*u)
}

type Visit=Stage & {effect:string,target?:string,targets?:readonly string[]}

export function pressureRoute(v:Pick<Visit,'effect'|'target'|'targets'>){
  return v.effect==='pressure'||v.target==='pressure'||!!v.targets?.includes('pressure')
}

export function forearmExit(v:Visit){
  if(v.from!=='pressure'||v.locked||!pressureRoute(v))return
  if(v.site==='body')return .91
  if(v.site==='heart')return v.targets?.includes('heart')?.365:.61
  if(v.site==='kidney')return .437
}

export type Inlet='forearm'|'thigh'|'duct'
export interface Handoff {
  t:number
  weight:number
  renal:number
  returning?:boolean
  gastric?:number
  brachial?:number
  arm?:number
  entry?:{region:Inlet,progress:number,start?:number}
  supply?:{organ:Supply,progress:number}
}

type Supply='pancreas'|'muscle'|'liver'|'coronary'

function downstream(v:Visit):Handoff|undefined{
  const {from,site,phase:p}=v
  const vein=from==='plasma'
  const direct=from==='heart'||from==='artery'
  const hepatic=from==='sinusoid'&&site==='brain'
  if(!vein&&!hepatic&&!(direct&&(site==='brain'||site==='muscle'||site==='pancreas'&&v.target==='islet')))return
  const organ=site==='heart'?'coronary':site==='artery'&&v.next==='gland'?'gastric':site
  if(organ!=='gastric'&&organ!=='brain'&&organ!=='lungs'&&organ!=='coronary'&&organ!=='muscle'&&organ!=='kidney'&&organ!=='liver'&&organ!=='pancreas')return
  const start=vein?.223:hepatic?.143:from==='artery'?.699:outflow
  const arrival=vein?(organ==='lungs'?.312:.226):0
  const arch=vein?.557:hepatic?.493:from==='artery'?0:.134
  const end=organ==='lungs'?.461:organ==='coronary'?outflow:.699
  const t=start===end?end:start+(end-start)*fraction(p,arrival,organ==='lungs'?.637:arch)
  const enter=vein||hepatic?ramp(fraction(p,0,.042)):1
  const weight=enter*(1-ramp(fraction(p,organ==='brain'?.746:.781,.956)))
  if(vein&&t<.377)return {t,weight,renal:0,entry:{region:'forearm',progress:Math.min(1,p/arrival),start:plasmaStation}}
  if(organ==='lungs')return {t,weight,renal:0}
  if(organ==='gastric'){
    const gastric=fraction(p,arch,1)
    return {t,weight:enter*(1-ramp(fraction(gastric,.825,1))),renal:0,gastric:p>=arch?gastric:undefined}
  }
  const progress=fraction(p,arch,organ==='brain'?.804:.887)
  if(organ==='brain')return {t:t+.295*progress,weight,renal:0}
  if(organ==='kidney'||!progress)return {t,weight,renal:progress}
  return {t,weight,renal:0,supply:{organ,progress}}
}

const plasmaOrigins:Partial<Record<Visit['site'],number>>={
  heart:outflow,lungs:returning,artery:.699,liver:.223,sinusoid:.223,portal:.223,
}
export const plasmaStation=.59
export function plasmaInlet(v:Visit) {
  if(v.site==='plasma'&&!v.locked&&plasmaOrigins[v.from]!=null)return .441
}

export function routeClips(stops:Stop[],effect:string){
  const clips:Record<string,[number,number]>={}
  const at=(s:Stop,t:number)=>s.from+(s.to-s.from)*t
  for(let i=1;i<stops.length-1;i++){
    const current=stops[i],before=stops[i-1]
    const visit={site:current.id,from:before.id,next:stops[i+1]?.id,phase:0,locked:false,effect}
    if(plasmaInlet(visit)){
      clips['blood-sample']=[at(before,.72),at(current,.766)]
    }
    const path=downstream(visit)
    if(!path)continue
    const arm=path.entry?.region==='forearm'
    const from=arm?'arm':before.id
    const start=at(before,arm?.672:.79)
    if(arm)clips['venous-return']=[start,at(current,current.id==='lungs'?.422:.284)]
    clips[from+'-to-'+current.id]=[start,current.to]
  }
  return clips
}

export function transitAt(v:Visit,route?:string):Handoff|undefined{
  if(v.locked||v.effect==='aerosol')return
  if(v.transferEnd)v={...v,phase:Math.min(1,v.phase/v.transferEnd)}
  const {site,from,next,phase:p}=v
  const smooth=(a:number,b:number)=>{
    const t=Math.max(0,Math.min(1,(p-a)/(b-a)))
    return t*t*(3-2*t)
  }
  const into=(a:number,b:number,weight=1)=>({t:a+(b-a)*p,weight,renal:0})
  const exit=1-smooth(.78,1)
  const outbound=route||v.target==='barrier'||v.target==='islet'?downstream(v):undefined
  if(outbound)return outbound
  const sample=plasmaInlet(v)
  if(sample&&p<sample+.155){
    const t=plasmaOrigins[from]!
    const arch=t===.699?0:.022+.394*(.699-t)
    const travel=arch?fraction(p,0,arch):1
    const arm=fraction(p,arch,sample-.065)
    return {t:t+(.699-t)*travel,weight:1-smooth(sample+.078,sample+.155),renal:0,arm:ramp(arm)}
  }
  if(sample&&p>.779&&next!=='binding'&&next!=='lipoprotein')
    return {t:.699,arm:1,weight:smooth(.779,.845)*(1-smooth(.935,1)),renal:0}
  if(next==='plasma'&&(site==='liver'||site==='sinusoid'||site==='portal')){
    const enter=site==='sinusoid'?.772:.605
    const start=site==='portal'?.059:.143
    return {t:start+(.223-start)*fraction(p,enter,1),weight:smooth(enter,enter+.14),renal:0}
  }
  if(site==='vein'&&next==='heart')return into(inflow,.214,smooth(.18,.64))
  if(site==='heart'){
    const gastric=next==='stomach'&&v.effect==='gastric'
    const end=next==='lungs'?pulmonary:(next==='kidney'||gastric)?.699:outflow
    const onward=route&&(next==='brain'||next==='muscle')||v.target==='islet'&&next==='pancreas'
    const leave=next==='lungs'||next==='kidney'||next==='artery'||next==='plasma'||onward||gastric?1:exit
    const include=from==='vein'?1:smooth(.006,.219)
    if(from==='vein'||from==='liver'||from==='sinusoid'||from==='portal'){
      const start=from==='vein'?.214:from==='portal'?.059:.143
      return into(start,end,include*leave)
    }
    if(from==='skin'||from==='duct'||from==='muscle'||from==='junction'||from==='infusion'){
      const region=from==='duct'?'duct':from==='muscle'||from==='junction'||route==='injection'?'thigh':'forearm'
      const arrival=next==='lungs'?.58:.376
      const t=.223+(end-.223)*Math.max(0,(p-arrival)/(1-arrival))
      return {t,weight:smooth(.002,.103)*leave,renal:0,entry:{region,progress:Math.min(1,p/arrival)}}
    }
    if(from==='lungs'||from==='alveolus')return into(.494,end,include*leave)
    if(next==='lungs'||next==='artery'||next==='kidney'||next==='plasma')return into(.223,end,include)
  }
  if(site==='lungs'&&from==='heart')return into(pulmonary,returning,next==='artery'||next==='plasma'?1:exit)
  if(pressureRoute(v)){
    if(site==='artery'&&(from==='heart'||from==='lungs')){
      const start=from==='lungs'?returning:outflow
      return {t:start+(.699-start)*smooth(0,.214),weight:1,renal:0,brachial:smooth(.214,.653)}
    }
    if(site==='pressure'||site==='binding'&&v.effect==='pressure')return {t:.699,weight:1,renal:0,brachial:1}
    const retreat=forearmExit(v)
    if(retreat&&p<retreat)return {t:.699,weight:1-smooth(.56*retreat,retreat),renal:0,brachial:1}
  }
  if(site==='artery'&&(from==='lungs'||from==='heart'))return into(from==='heart'?outflow:returning,.699,next==='kidney'||next==='plasma'||(route||v.target==='barrier')&&next==='brain'?1:exit)
  if(site==='stomach'&&from==='heart'&&next==='gland'&&v.effect==='gastric')
    return {t:.699,weight:1-smooth(.825,1),renal:0,gastric:p}
  if(site==='kidney'&&(from==='artery'||from==='heart'))return {t:.699,weight:1-smooth(.59,.989),renal:smooth(0,.87)}
}

function arrivalPhase(v:Visit,route?:string){
  if(v.effect==='aerosol')return
  const at=(phase:number)=>transitAt({...v,phase},route)
  const settle=(from:number,to:number,reached:(path:Handoff)=>boolean)=>{
    for(let i=0;i<16;i++){
      const mid=(from+to)/2,path=at(mid)
      if(!path||reached(path))to=mid
      else from=mid
    }
    return to
  }
  const transfer=v.transferEnd||((route||v.target==='islet'||v.target==='barrier')&&downstream(v))
  const renal=v.site==='kidney'&&(v.from==='artery'||v.from==='heart')
  const gastric=v.site==='stomach'&&v.from==='heart'&&v.next==='gland'&&v.effect==='gastric'
  if(transfer||renal||gastric){
    const end=v.transferEnd??1
    return settle(end/2,end,path=>path.weight<.05)
  }
  const retreat=forearmExit(v)
  if(retreat&&v.site!=='body')return retreat
  const sample=plasmaInlet(v)
  if(sample)return settle(sample,.75,path=>path.weight<.05)
  if(v.site==='lungs'&&v.from==='body')return .8
  if(v.site==='artery'&&v.from==='lungs'){
    const arch=at(1)?.t
    if(arch)return settle(0,1,path=>path.t>=(outflow+arch)/2)
  }
  if(v.site!=='heart')return
  const initial=at(0),final=at(1)
  if(!initial||!final||initial.t>=final.t)return
  const target=initial.t<pulmonary?(inflow+pulmonary)/2:(returning+outflow)/2
  if(target>initial.t&&target<final.t)return settle(0,1,path=>path.t>=target)
}

export function registerPassages(stops:Stop[],profile:Pick<Visit,'effect'|'target'|'targets'>,route?:string,windows?:Map<string,number>){
  for(const [i,stop] of stops.entries()){
    const v:Visit={...profile,site:stop.id,from:stops[i-1]?.id??'body',next:stops[i+1]?.id,phase:0,locked:false}
    const entry=windows?.get(stop.id)
    // Finish the incoming vessel view before a molecular close-up on the same organ.
    if(entry&&route&&(downstream(v)||v.site==='heart'&&transitAt(v,route)))v.transferEnd=stop.transferEnd=entry*.89
    const phase=arrivalPhase(v,route)
    if(phase)stop.arrival=stop.from+phase*(stop.to-stop.from)
  }
}

const fraction=(p:number,a:number,b:number)=>Math.max(0,Math.min(1,(p-a)/(b-a)))
const ramp=(u:number)=>u*u*(3-2*u)
export const hepaticShare=.7

export function hepaticSite(phase:number) {
  return phase<.195?'liver':phase<.335?'sinusoid':phase<.45?'hepatocyte':phase<.543?'cyp':'conversion'
}

// The camera follows the venous outlet, pulmonary circuit and renal supply on the same source clock.
export function clearanceAt(p:number) {
  const hepatic=Math.min(1,p/hepaticShare)
  const kidney=.79+.21*fraction(p,.806,1)
  const chest=fraction(p,.561,.735)
  const supply=fraction(p,.735,.851)
  const weight=ramp(fraction(p,.55,.602))*(1-ramp(fraction(p,.84,.874)))
  const t=.143+(.699-.143)*chest
  const path:Handoff|undefined=weight>0?{t,weight,renal:supply,returning:true}:undefined
  const passage=path&&hepatic>=.802&&path.renal<.88?renalPassage(path):undefined
  return {hepatic,kidney,path,passage}
}

function renalPassage({t,renal}:Handoff) {
  if(t<inflow)return {place:'blood',action:'The hepatic veins drain into the inferior vena cava.'} as const
  if(t<outflow)return passageAt(t)
  return {place:'blood',action:renal?'The descending aorta supplies the left renal artery.':'The left ventricle sends blood into the aorta.'} as const
}
