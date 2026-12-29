import { transitAt,passageAt,pressureRoute,registerPassages } from '../../player/transit.ts'
import type { Frame } from '#player'
import type { Depiction, Observation } from '../activity.ts'
import type { RecordedRun } from '../types.ts'
import { drive, fractionAt, profile, type Binding, type Samples } from './traces.ts'
import { bindingSite,describeSite,type BindingSite } from '../sites.ts'
import { delivery } from '../exposure/intake.ts'
import type { Selection } from '../molecular/program.ts'
import { sequence, type Visit } from './sequence.ts'

export type Medicine=Samples & Visit & Binding & {
  targets?:string[]
  microscope?:boolean
  renal?:boolean
  label:string
  binding?:BindingSite
  introduced:boolean
  before?:number
  control:Record<string,number>
}

const fmt=(n:number)=>n===0?'0':n==null?'—':Number(n.toPrecision(3)).toString()
const pc=(n:number)=>fmt(n*100)+'%'

export function describe(m:Medicine):[string,string]{
  const {site,at:v,unit,label,product,control:c,route,effect}=m
  const value=(key:string)=>fmt(v[key])+' '+unit
  const plasma=unit==='µg/L'?'plasma':'venous'
  const summary=' Plasma '+label.toLowerCase()+' is '+value(plasma)+'.'
  switch(site) {
    case 'mouth':
    case 'trachea':
    case 'airway':
    case 'alveolus':{
      const name={mouth:'Mouth',trachea:'Trachea',airway:'Bronchi',alveolus:'Alveoli'}[site]
      if(!m.introduced) return [name+' · Before inhalation','The inhaler releases its aerosol at '+m.before+' s. Lung movement follows the recorded volume.']
      const pair=site==='airway'||site==='alveolus'
      const key=site==='alveolus'?'alveoli':site
      const local=pair?key+'L':key
      const deposited=v[local]+(pair?v[key+'R']:0)
      return [name+' · '+fmt(deposited)+' µg deposited',
        'Airborne '+label.toLowerCase()+' is '+(pair?value('air.'+local)+' on the left and '+value('air.'+key+'R')+' on the right':value('air.'+local))+
        '. Gold follows regional aerosol concentration. The deposited total counts all deposition here so far, including material since absorbed or cleared.']
    }
    case 'binding':{
      const [title,description]=describeSite(m.binding!)
      if(effect==='pressure'&&m.binding?.membrane)return [title,
        'The gold marker illustrates the route from blood to a receptor on a muscle cell in the artery wall. The source does not give a local crossing time. '+description]
      return [title,description]
    }
    case 'swallow':return ['Oesophagus','The formulation travels with the first sip of water. The swallow is illustrative. The release model begins at administration, without a separate transit delay.']
    case 'stomach':
      if(effect==='gastric'&&m.from==='heart'&&!m.locked)return [m.phase<.583?'Descending aorta':'Gastric artery',
        'The camera follows arterial supply back to the stomach. Arterial plasma contains '+value('arterial')+'. The branch supplying the gland is representative.']
      if(effect==='gastric'&&m.from==='gland'&&!m.locked&&m.phase<.52)return ['Gastric vein',
        'The capillaries collect into a venule that drains through the gastric vein to the portal circulation. The model does not measure this vein separately.']
      if(effect==='gastric')return ['Stomach · pH '+v.acidity.toFixed(2),
        fmt(v.solid)+' mg remains in the oral formulation. The enteric coating delays release until the intestine. Gastric pH is '+v.acidity.toFixed(2)+' versus '+fmt(c.acidity)+' in the control.']
      return ['Oral dose · '+pc(m.strength.solid)+' intact','The remaining solid follows the model’s unreleased oral input. Position, shape and water are illustrative. Dissolved material passes into the intestinal lumen.']
    case 'gut':
      return ['Small intestine · Release', (v.pellets==null?'':fmt(v.pellets)+' mg remains coated in the intestine. ')+fmt(v.lumen)+' µmol is dissolved in the intestinal lumen. Gold marks the parent compound.']
    case 'absorption':
      return ['Gut wall · '+fmt(v.absorption)+' µmol/min','Transfer into the intestinal wall is '+fmt(v.absorption)+' µmol/min. A representative fold shows the crossing. Gut plasma is '+value('gut')+'.']
    case 'portal':
      return ['Portal vein · '+value('portal'),'Portal blood carries absorbed '+label.toLowerCase()+' from the intestinal circulation to the liver. The portal plasma sample is '+value('portal')+'.']
    case 'pancreas':
    case 'islet':
      return ['Pancreatic islet','The beta cell is a structural reference. The run does not measure insulin secretion or glucose in the islet.']
    case 'liver':
    case 'sinusoid':
      if(product) return [site==='liver'?'Liver · '+value('liver'):product+' · '+fmt(v.conversion)+' µmol/min',
        'Gold tracks '+label.toLowerCase()+'. Violet tracks '+product+'. The model gives '+fmt(v.conversion)+' µmol/min of this conversion in the liver. Hepatic vein plasma carries '+value('met.hepatic')+' of the product. Other products are included in the balance.']
      return ['Liver vessels · '+value('liver'),'The vascular sample is '+value('liver')+'. This recording does not identify a liver product.']
    case 'vein':
      if(!m.introduced) return [route==='reversal'?'Before reversal':route==='infusion'?'Before infusion':'Before injection',
        (route==='reversal'?'This run also includes earlier fentanyl. ':'')+'The archived intervention starts at '+m.before+' s. The vena cava reads '+value('venous')+'.']
      return [route==='infusion'?'Infusion · Vena cava':'Injection · Vena cava','The recorded venous concentration is '+value('venous')+'. This view starts at the central vein. The archive does not locate a needle in a limb.']
    case 'artery':
      if(pressureRoute(m)&&v.arterial!=null&&!m.locked&&m.phase>.321)
        return [m.phase>.79?'Forearm arteriole':'Left arm · Arterial supply',
          'The branch carries the modeled arterial signal into forearm muscle. The arterial sample is '+value('arterial')+'. No separate arm concentration was measured.']
      return v.arterial!=null?['Aorta · '+value('arterial'),'The arterial sample is '+value('arterial')+'. The color inside each vessel follows the recorded regions and estimated transit between them.']:
        ['Plasma · '+value(plasma),'The archive supplies plasma and venous measurements only. Flow from the venous sample estimates the downstream signal.']
    case 'heart':{
      const path=transitAt(m)
      const section=path&&path.weight>.36?passageAt(path.t):null
      const name=section?.place==='lungs'?'Pulmonary circulation':section?.place==='portal'?'Hepatic return':
        v.heartRate==null?'Heart · Circulation':'Heart · '+Math.round(v.heartRate)+' bpm'
      return [name,
        'Venous blood passes through the right heart toward the lungs and returns to the left heart.'+summary+
        (v.cardiac!=null?' Recorded cardiac output is '+fmt(v.cardiac)+' L/min.':' The beat is a reference cycle.')]
    }
    case 'lungs':
      if(effect==='aerosol')return ['Inhalation · '+fmt(v.resistance)+' cmH₂O s/L',
        'Inspiratory resistance is '+fmt(v.resistance)+' cmH₂O s/L and expiratory resistance is '+fmt(v.expiratory)+' cmH₂O s/L. These are whole-system measurements.'+summary]
      return [v.respiration==null?'Pulmonary circulation':'Breathing · '+fmt(v.respiration)+' / min',
        (route==='inhaled'?'The input is inhaled. ':'')+(v.tidal!=null?'The recording gives '+fmt(v.tidal)+' mL per breath. ':'')+
        (v.lungL!=null?'Left and right lung vessels carry '+value('lungL')+' and '+value('lungR')+'.':'The lungs connect the two sides of the heart.')+
        (route==='reversal'?' The recording includes fentanyl before naloxone.':'')]
    case 'barrier':
      return ['Cerebral capillary · '+value('brain'),'The recorded value describes blood in the brain. The capillary wall, supporting cells and molecular target are structural references. The study gives no local flux, tissue concentration or receptor occupancy.']
    case 'brain':
      return ['Brain vessels · '+value('brain'),'This is a vascular concentration of '+value('brain')+'.'+
        (v.sedation!=null?' The model sedation index is '+fmt(v.sedation)+'.':'')+' The sample does not measure brain tissue or consciousness.']
    case 'pressure':
      return ['Pressure · '+Math.round(v.systolic)+' / '+Math.round(v.diastolic)+' mmHg',
        'Systolic and diastolic pressures are '+fmt(v.systolic)+' and '+fmt(v.diastolic)+' mmHg. '+
        (c.systolic!=null?'The no-input reference is '+fmt(c.systolic)+' / '+fmt(c.diastolic)+' mmHg. Venous '+product+' is '+value('met.venous')+'. ':'')+
        'The wall pulse illustrates pressure changes. The source gives no local diameter.']
    case 'gland':
      return ['Gastric pumps · '+pc(v.active/(v.active+v.inactive))+' active','Active pumps are '+fmt(v.active)+' model units versus '+fmt(c.active)+' in the no-input run. The secretion signal is '+fmt(v.secretion)+' mmol/min. Gastric pH is '+v.acidity.toFixed(2)+'. The protein view uses a porcine pump structure (6JXK). Gold marks Cys813, a site of inhibition. The structure contains no bound omeprazole.']
    case 'kidney':
      return v.kidneyL!=null?['Kidney vessels · '+value('kidneyL'),'The left kidney vascular sample is '+value('kidneyL')+' and the right is '+value('kidneyR')+'.'+(v.perfusion!=null?' Total renal blood flow is '+fmt(v.perfusion)+' L/min.':'')]:
        ['Kidney plasma · '+value('kidney'),'The shared kidney compartment contains '+value('kidney')+' of the parent and '+value('met.kidney')+' of '+product+'.']
    case 'glomerulus':
      return ['Filtration · '+fmt(v.filtration)+' mL/min','The filtration rate is for both kidneys. This glomerulus illustrates one filtering unit. Final urine production is '+fmt(v.production)+' mL/min.']
    case 'carrier':
    case 'tubule':
      if(effect==='diuresis'){
        const close=site==='carrier'||!m.locked&&m.phase>=.49&&m.phase<.78
        const cue=close?'NKCC2 · Predicted structure':'Sodium · '+fmt(v.sodium)+' g/day'
        return [cue,'In the thick ascending limb, NKCC2 takes up one sodium, one potassium and two chloride ions together. Furosemide inhibits this transport from the tubular side. The protein is an AlphaFold prediction. The ion groups illustrate the mechanism. There is no bound drug pose or occupancy measurement. The recording gives '+fmt(v.tubuleL)+' g/L sodium in the left tubule, '+fmt(v.sodium)+' g/day excreted across both kidneys and '+fmt(v.production)+' mL/min of urine.']
      }
      if(effect==='glucose')return ['Urinary glucose · '+fmt(v.glucose)+' mmol','One SGLT2 carrier illustrates inhibition in a proximal tubule. Total glucose excreted is '+fmt(v.glucose)+' mmol versus '+fmt(c.glucose)+' mmol in the no-input run. The model gives '+fmt(v.glucoseRate)+' mmol/min now.']
      return ['Renal handling · '+fmt(v.urine)+' µmol',fmt(v.urine)+' µmol of drug-related material has reached urine. The source gives one cumulative total across both kidneys.']
    case 'ureter':
      return ['Urine · '+fmt(v.production)+' mL/min','The recorded production rate sets the visible fluid flow. The ureter contractions and transit time are illustrative.']
    case 'bladder':
      if(v.urineTotal!=null)return ['Urine formed · '+fmt(v.urineTotal)+' mL',fmt(v.urineTotal)+' mL of urine and '+fmt(v.sodiumTotal*1000)+' mg of sodium accumulated in the run. These totals integrate recorded rates. The bladder fill is illustrative.']
      return ['Urinary total · '+fmt(v.urine)+' µmol',fmt(v.urine)+' µmol of parent and products is counted in urine. The combined model balance also includes '+fmt(v.feces)+' µmol in faeces.']
    case 'channel':
      return ['Acetylcholine · 9DMH','A human muscle receptor with two acetylcholine molecules bound, in an archived structure. The bound molecules are the natural transmitter. No drug occupancy is measured.']
    case 'muscle':
    case 'junction':
      if(site==='junction'&&effect!=='block')return ['Motor end plate','A motor neuron releases acetylcholine at a muscle fibre. The recording measures muscle vessels and plasma. The synapse shows reference activity without a measured change in transmission.']
      if(effect==='block'){
        const action=m.mechanism==='depolarizing'?'Persistent depolarization impairs further activation.':'Competitive antagonism limits acetylcholine signalling.'
        return ['Motor block · '+pc(v.block),action+' The recording supplies a whole-body block index of '+fmt(v.block)+'. The cyan muscle signal illustrates transmission. Receptor counts and local force are unavailable.']
      }
      return ['Muscle vessels · '+value('muscle'),'This case uses an intramuscular input. The recording measures muscle vasculature. The specific muscle and needle site are unknown.']
    default:
      return [label+' · '+value(plasma),summary.trim()+' This is one reference run. Gold follows the parent compound.'+(product?' Violet follows '+product+'.':'')]
  }
}

export function pharmacology(run:RecordedRun,file:string,id:string,label:string,spec:Binding,key?:string,extension?:Selection,cortical=false):Depiction {
  const p=profile(run,file,id,spec)
  const binding=bindingSite(key)
  if(binding && binding.name!==(spec.analyte??label)) throw Error('Incorrect binding partner for '+label)
  const {select,timing,places,sections,stops,targets}=sequence(spec,p,binding!=null,extension,cortical)
  registerPassages(stops,{effect:spec.effect,targets})
  if(binding?.membrane?.source==='P31639')places.binding='SGLT2'
  const renal=Object.hasOwn(sections,'kidney')
  const body=drive(p,timing)
  const controls:Record<string,number[]>={}
  const endpoints:Record<string,string>={'Systolic pressure':'systolic','Diastolic pressure':'diastolic',
    'Active proton pumps':'active','Stomach acidity':'acidity','Glucose passed into urine':'glucose'}
  for(const group of run.track.groups) {
    const channel=group.series.find(v=>v.name==='Control')
    if(channel && endpoints[group.name]) controls[endpoints[group.name]]=channel.values as number[]
  }
  let last:Frame|undefined,prior:Observation
  function sample(frame:Frame):Observation{
    if(last===frame)return prior
    const values=p.sample(frame.source,frame.body)
    const progress=fractionAt(frame.source,timing)
    const inspection=frame.inspecting?frame.view:undefined
    const i=frame.row,j=Math.min(run.time.length-1,i+1)
    const u=i===j?0:(frame.source-run.time[i])/(run.time[j]-run.time[i])
    const control=Object.fromEntries(Object.entries(controls).map(([key,lines])=>[key,lines[i]+u*(lines[j]-lines[i])]))
    const medicine:Medicine={...values,...spec,targets,renal,microscope:targets.includes('sinusoid'),...select(progress,inspection),label:spec.analyte??label,binding,control,before:p.start,introduced:frame.source>=p.start}
    const [cue,detail]=describe(medicine)
    last=frame
    const gut=p.oral?delivery({route:values.at.pellets!=null?'capsule':'tablet'},
      {elapsed:values.stamp,strength:values.strength,release:null,absorption:values.strength.absorption},values.strength.solid):undefined
    if(gut?.oral&&values.at.pellets!=null){
      gut.oral.coating={pellets:values.at.pellets/p.maximum.solid,dissolved:values.at.lumen/values.total!}
    }
    return prior={mode:'medicine',vital:body(values),progress,inspection,medicine,gut,cue,detail}
  }
  const regional={series:p.series,time:p.time}
  return {sample,places,sections,stops,timing,regional,source:p.source}
}
