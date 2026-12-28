import type { Frame } from '#player'
import { outflow,passageAt,transitAt,type Handoff } from '../../player/transit.ts'
import { names,type Site,type Visit } from '../itinerary.ts'
import { describeSite,type BindingSite } from '../sites.ts'
import type { Readout } from './signals.ts'
import type { Role,Pathway } from './path.ts'

const subjects:Partial<Record<Site,Role[]>>={
  heart:['heart','arterial','plasma'],lungs:['lungs','plasma'],artery:['arterial','lipid','plasma'],
  lipoprotein:['lipid'],plasma:['plasma','arterial','lipid','glucose','amino','inr','clamp','second','product','secondary','tertiary','insulin','other'],
  liver:['liver','productLiver','hepatic','product','lipid','plasma'],portal:['portal','glucose','amino','plasma'],
  sinusoid:['productLiver','liver','product','secondary','tertiary','hepatic','plasma'],brain:['brain','csf','plasma'],
  barrier:['brain','arterial','plasma'],skin:['skin','plasma'],pancreas:['glucose','insulin','plasma'],islet:['glucose','insulin'],
  csf:['csf','plasma'],stomach:['stomach','ph'],gland:['ph'],gut:['gut','jejunum','ileum','pending'],
  absorption:['wall','input','pending','gut'],kidney:['kidney','renal','urine','inhibition','plasma'],bladder:['urine'],
  adipose:['fat','lean'],leukocyte:['cell','plasma'],muscle:['muscle','clamp','amino','plasma'],joint:['score'],
  lymph:['lipid'],lacteal:['lipid'],duct:['lipid'],infusion:['plasma'],
}
const narrative:Partial<Record<Site,string>>={
  swallow:'A swallow travels down the oesophagus. Its size, transit and the liquid around it illustrate oral entry.',
  stomach:'The stomach receives and mixes the swallowed material. The fluid level is illustrative.',
  gut:'The cutaway reveals the folds inside the small intestine. Particle positions illustrate mixing and release.',
  absorption:'A villus brings the intestinal lining close to a capillary. Local transfer and the position of each marker are illustrative.',
  portal:'Blood from the intestine joins the portal vein on its way to the liver.',
  sinusoid:'Portal and arterial blood mix in a liver sinusoid. The two colors distinguish compounds. Their relative brightness cannot measure a conversion rate.',
  heart:'The reference heart moves blood from its right side to the lungs and from its left side to the body.',
  lipoprotein:'ApoB100 wraps around an LDL particle. Its path follows the human structure 9EA7. The lipid shell and core are representative. Blood LDL does not determine the size of a single particle.',
  plasma:'The vessel shows a representative field of blood cells moving through plasma. Marker intensity follows each recorded signal relative to its own range.',
  tubule:'The proximal tubule lies beside the peritubular circulation. The blood-facing membrane is a reference for renal secretion. The plasma study does not measure the transfer rate across it.',
  artery:'The aorta distributes blood from the left ventricle.',
  infusion:'An infusion enters the venous circulation. The location on the arm is representative.',
  leukocyte:'The white-cell reading covers the uncharged fraction in the cytosol. These measurements cannot establish infection clearance.',
  barrier:'Brain tissue and circulating blood have separate signals. The passage across one representative brain capillary illustrates the interface.',
  csf:'The ventricular space contains cerebrospinal fluid. Its concentration is distinct from a brain tissue measurement.',
  trachea:'Inhaled material passes through the trachea.',
  airway:'The bronchi divide into smaller airways on the way to the air sacs.',
  alveolus:'The wall of an air sac separates inhaled material from pulmonary blood. The local transfer pattern is illustrative.',
  gland:'The dots represent acidity in the stomach. The study reports a mean pH over the previous hour. It gives no instantaneous pump activity.',
  pancreas:'The pancreas is shown as a reference location. A blood measurement alone gives no local secretion rate.',
  islet:'Insulin and glucose were sampled in blood. Granules in this islet illustrate release. Individual cell output is unknown.',
  lacteal:'A central lymphatic vessel collects packaged fat in the villus. The route is illustrative.',
  lymph:'Lymph passes through a representative mesenteric node. The measurements cover blood only.',
  duct:'The thoracic duct returns lymph to the venous circulation.',
  adipose:'This sample illustrates fat tissue. The individual cells have no measured size or composition.',
  bladder:'Color follows the recorded change in the urinary ratio to creatinine. The study gives no bladder volume.',
  joint:'The knee illustrates a joint. The pain score is an average over a trial arm, with no local inflammation measurement.',
}
const supply:Record<NonNullable<Handoff['supply']>['organ'],[string,string]>={
  pancreas:['Splenic artery → pancreas','A branch of the splenic artery supplies the illustrated part of the pancreas.'],
  coronary:['Coronary artery','A coronary artery branches from the aorta to supply the heart muscle.'],
  liver:['Hepatic artery','The arterial supply joins the separate portal supply in the liver.'],
  muscle:['Arterial supply · Thigh','The camera follows a branch of the left leg supply to a muscle bed.'],
}

export function explainPassage(chapter:string){
  const [from,to]=chapter.split('-to-')
  const venous='Blood from the arm returns through the superior vena cava to the right heart.'
  if(chapter==='venous-return'||to==='lungs')return venous+' The right ventricle sends it to the lungs.'
  if(chapter==='blood-sample')return 'The left arm receives blood from the aorta. After exchange in the hand, blood returns in veins. The close-up illustrates a sample.'
  const approach=from==='arm'?'The arm vein drains toward the right heart. Blood crosses the lungs and returns to the left heart. ':''
  if(to==='brain')return approach+'The left ventricle pumps blood into the aorta. The camera follows the left carotid supply to the brain.'
  if(to==='kidney')return approach+'The left renal artery branches from the abdominal aorta to supply the kidney.'
  if(to==='liver'||to==='pancreas'||to==='muscle'||to==='heart')return approach+supply[to==='heart'?'coronary':to][1]
}

function bloodRoute(visit:Visit&{effect:string},path:Handoff):[string,string]|undefined {
  if(visit.site==='plasma'&&path.arm!=null){
    if(path.arm===1&&visit.phase>=.48&&visit.phase<=.879)return
    if(path.t>=outflow)return ['Blood · Left arm','The camera follows the left arm supply through a tissue bed to a vein.']
  }else if(visit.from!=='plasma'&&visit.site!=='brain'&&!(visit.from==='heart'&&visit.site==='muscle'))return
  if(path.entry&&path.entry.progress<1)return ['Venous return','Blood from the arm returns to the right atrium through the superior vena cava.']
  if(path.supply)return supply[path.supply.organ]
  if(path.renal)return ['Aorta → left kidney','A branch of the abdominal aorta carries blood to the left kidney.']
  if(path.t>=outflow&&visit.site!=='brain')return ['Aorta','Blood leaves the left ventricle through the aorta.']
  const step=passageAt(path.t)
  return [step.label,step.action]
}

const number=(v:number)=>Number(v.toPrecision(4)).toString()

export function describe(label:string,spec:Pathway,visit:Visit & {effect:string},frame:Frame,d:Readout,binding?:BindingSite):[string,string]{
  const {site}=visit
  if(site==='binding'&&binding)return describeSite(binding)
  const values=(subjects[site]??[]).map(role=>d.labels[role]).filter(f=>f!=null)
  const selected=values.length?values.slice(0,site==='plasma'?4:2):Object.values(d.labels).slice(0,1)
  const text=selected.map(field=>{
    const v=frame.values[field.key]
    return field.label+' '+(v==null?'unavailable':number(v)+' '+field.unit)
  }).join(' · ')
  const stamp=number(frame.sampled)+' '+({hours:'h',days:'d',seconds:'s',minutes:'min',percent:'% of this recording'})[d.clock]
  const release=d.release!=null&&['skin','gut','absorption','infusion'].includes(site)?
    ' The model has delivered '+number(d.release*100)+'% of the available first input to the central compartment.':''
  const path=transitAt(visit,spec.route)
  const route=path&&path.weight>.55?bloodRoute(visit,path):undefined
  if(route)return [route[0],route[1]+' This is a reference route. The recording gives no local travel time. '+stamp+' · '+text+'.']
  let description=narrative[site]??'This anatomy shows a reference location. The readings cover only the named samples.'
  const cue=names[site]
  if(site==='body') {
    description=spec.process==='relative'?'Time is a fraction of this run. Each quantity uses its own peak.':spec.route==='study'?
      'Playback covers the recorded outcomes. No intake timing is inferred.':'The body shows a reference route. Only the named measurements are quantitative.'
    return [label,description+' '+stamp+' · '+text+'.']
  }
  if(site==='sinusoid'&&!d.labels.product&&!d.labels.productLiver&&!d.labels.secondary)
    description='Portal and arterial blood mix between liver cells. This view has no measured local product concentration or formation rate.'
  if(site==='sinusoid'&&d.disposition)description='Blood passes between liver cells. Total clearance includes all routes out of the modeled compartments. The source curve measures plasma exposure.'
  if(site==='skin'){
    description=spec.route==='patch'?'Material from a patch crosses the skin to reach small vessels. The transfer pattern is illustrative.':
      'The sample shows the first depot among fat cells beneath the skin. The local spread and capillary uptake are illustrative.'
  }
  if(site==='mouth')description=spec.route==='buccal'?'Nicotine can enter through the lining of the mouth. A swallowed fraction also reaches the gut. The split is unknown here.':
    'An inhaled aerosol passes from the mouth to the airways. Its visible droplets illustrate the route.'
  if(site==='gland'&&!d.labels.ph)description='The gastric artery supplies the cells of the stomach lining. The plasma study does not measure stomach acidity or local drug levels.'
  if(site==='stomach'&&spec.process==='acid')description=narrative.gland!
  if(spec.route==='granules'){
    if(site==='swallow')description='The tablet disperses in the mouth. The swallow carries small coated granules.'
    if(site==='stomach')description='The granules remain coated in the stomach. Their spread and emptying illustrate a possible route.'
    if(site==='gut')description='The coating allows release in the small intestine. The study measured plasma concentrations only.'
  }
  if(site==='stomach'&&spec.route==='buccal')description='The swallowed portion can reach the stomach. The recording only quantifies brain and peripheral blood.'
  if(site==='islet'&&!d.labels.insulin)description='This islet illustrates glucose sensing. The study supplies no insulin measurement or rate of granule release.'
  if(site==='absorption'&&spec.route==='study')description='The villus illustrates the route into blood. The recording starts after ingestion with no direct measurement of intestinal transfer.'
  if(site==='plasma'&&spec.process==='pain')description='The circulation here is a reference. The trial provides a pain score only.'
  if(site==='plasma'&&spec.process==='coagulation')description='The S form and change in INR use different units. No individual clotting event can be inferred.'
  if(site==='plasma'&&spec.process==='platelet')description='Blood carries the parent compound and the H4 metabolite. The platelet is a reference. No aggregation response was recorded.'
  if(site==='plasma'&&spec.process==='clamp')description='The second reading is the glucose infusion used in the clamp study. It is a rate, separate from blood glucose concentration.'
  if(site==='brain'&&d.labels.csf&&!d.labels.brain)description='This reference brain contains the ventricular spaces. The recorded signal is in cerebrospinal fluid.'
  if(site==='portal'&&!d.labels.portal)description+=' The recording gives no local portal measurement.'
  if(site==='barrier'&&!d.labels.brain)description='The view approaches a brain capillary. Blood measurements give no individual brain-tissue concentration or crossing rate.'
  if(site==='barrier'&&d.amounts){
    const {unit,species:[parent]}=d.amounts
    const brain=parent.tissues.find(s=>s.site==='brain')
    if(brain){
      const direction=brain.rate>0?'toward brain tissue':brain.rate<0?'back toward blood':'balanced'
      description=parent.name+' in the brain compartment is '+number(brain.amount)+' '+unit+
        '. Net movement is '+direction+'. The direction follows modeled tissue amounts. Individual crossings and speeds are illustrative.'
    }
  }
  const limits=spec.amountLimits?.[site==='barrier'?'brain':site]
  if(limits)description+=' '+limits
  if(site==='barrier'&&spec.process==='relative')description+=' Each series uses its own maximum.'
  if(d.products){
    const p=d.products
    const central=number(100*p.central)+'% of the available parent input is in central product pools.'
    if(site==='sinusoid')description='The parent compound and newly formed products share the same circulation. '+central
    if(site==='plasma')description='Violet follows products returning from the liver. Each color uses its own scale. '+central
    if(site==='kidney')description='The renal artery delivers parent and products to the kidney. '+central+' These are systemic estimates, with no measured kidney concentration.'
    if(site==='glomerulus')description='Blood enters the glomerular capillaries. Some small solutes can pass into the filtrate while blood cells stay in the vessels. The reference model gives no filtration rate for individual compounds.'
    if(site==='tubule')description='Proximal tubule cells can secrete conjugates from nearby blood into the tubular fluid. Violet follows relative product elimination. '+p.limits
    if(site==='ureter'||site==='bladder')description=(site==='ureter'?'The renal pelvis drains into the ureter. Muscle contractions propel fluid toward the bladder. ':'The bladder receives fluid through both ureters. ')+
      'Violet indicates a possible urinary pathway. '+p.limits
  }
  const field=values[0]
  const value=field&&frame.values[field.key]
  const suffix=field&&value!=null&&field.unit.length<20&&!(site==='plasma'&&spec.process==='pain')&&
    (site==='plasma'||site==='gland'||site==='joint'||site==='leukocyte'||site==='islet'||site==='adipose'||
      site==='barrier'||site==='csf'||site==='bladder'||d.labels[site as Role])?
      ' · '+(field.unit==='pH'?'pH '+number(value):number(value)+' '+field.unit):''
  return [cue+suffix,description+release+' '+stamp+' · '+text+'.']
}
