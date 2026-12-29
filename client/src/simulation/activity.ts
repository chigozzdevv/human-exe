import { molecularRequest,term } from './molecular/terms.ts'
import type { Contents,Filtration } from './nutrition.ts'
import type { Visit } from './itinerary.ts'
import type { BindingSite } from './sites.ts'
import type { Medicine } from './medicine/index.ts'
import type { Concentrations } from './regional.ts'
import { fractionAt,type Timing } from './measure.ts'
import { stepping } from './movement.ts'
import { stress } from './stress.ts'
import { exchange,type Surface } from './surface.ts'
import { readings, type Physiology } from './physiology.ts'
import type { Frame } from '#player'
import type { RecordedRun } from './types.ts'
import { response } from './respiration.ts'
import type { Vitals } from './vitals.ts'

export interface Observation {
  cortical?:import('./molecular/cortex.ts').CorticalView
  molecular?:import('./molecular/program.ts').Molecular
  mode:'breathing'|'effort'|'pulse'|'ventilation'|'medicine'|'nutrition'|'exposure'|'rhythm'
  axis?:import('./rhythm.ts').Axis
  exposure?:import('./exposure/index.ts').Exposure
  gut?:Contents
  filtration?:Filtration
  medicine?:Medicine
  visit?:Visit & {effect:string}
  colorant?:Concentrations
  binding?:BindingSite
  hormone?:{organ:'adrenal'|'pancreas',activity:number,concentration:number,glucose?:number}
  physiology?:Physiology
  surface?:Surface
  vital: Vitals
  progress:number
  cue:string
  detail:string
  inspection?:string
  effort?:{load:number|null,oxygen:number,power:number}
}

export interface Places {
  stops?:readonly {id:string,from:number,to:number,arrival?:number}[]
  terms?:Record<string,string>
  places:Record<string,string>
  sections:Record<string,[number,number]>
}

export interface Depiction extends Places {
  regional?:import('./molecular/solution.ts').Regional
  bindingSignals?:Map<string,BindingSite>
  nativeSections?:Places['sections']
  clips?:Record<string,[number,number]>
  guide?:(body:Frame['body'])=>Places
  timing?:Timing
  source?:string
  sample(frame:Frame):Observation
}

const organs={heart:'Heart',lungs:'Lungs',airway:'Airways',alveolus:'Alveolus'}
const exercise={...organs,joint:'Knee',muscle:'Working muscle',forearm:'Forearm',fibre:'Muscle fibre'}
export function thoracic(run:RecordedRun,file:string,id:string,index:number,key?:string):Depiction {
  const data=readings(run,file,id,index)
  const {timing,source,profile}=data
  const drive=response(run,true,profile,timing)
  if(!drive) throw Error('Missing chest measurements for '+run.track.title)
  const field=(name:string)=>run.fields.find(f=>f.name===name)
  const active=field('Oxygen use')
  const stride=active&&profile.series.work?stepping(profile):undefined
  const volume=profile.series.volume??field('Lung volume'),work=field('Work rate level')
  const mode=active?'effort':volume?'breathing':field('Breathing rate')?'ventilation':'pulse'
  const altitude=!!profile.series.ambient
  const challenge=profile.series.adrenaline?stress(profile,key):undefined
  const places:Depiction['places']={...organs,...active?exercise:{}}
  const sections:Depiction['sections']={}
  if(active) Object.assign(sections,{heart:[.07,.16],lungs:[.16,.449],alveolus:[.18,.42],joint:[.505,.602],muscle:[.599,.887],fibre:[.693,.806]})
  if(active||volume)Object.assign(places,{phrenic:'Phrenic nerves',vagus:'Vagus nerve',diaphragm:'Diaphragm'})
  if(stride){places.motor='Quadriceps motor branches';sections.motor=[.488,.649]}
  if(profile.series.temperature||profile.series.skinFlow)places.skin='Skin'
  if(profile.series.skinFlow)places.sweat='Sweat gland'
  if(profile.series.temperature)sections.skin=[.11,.684]
  if(profile.series.outside)sections.skin=sections.sweat=[0,.536]
  if(altitude)Object.assign(sections,{lungs:[0,.213],alveolus:[.236,.539],heart:[.678,.882]})
  if(!volume&&!active&&!altitude) Object.assign(sections,{heart:[.182,.44],lungs:[.59,.88]})
  if(volume) Object.assign(sections,{phrenic:[.04,.29],diaphragm:[.11,.38],lungs:[0,.52],alveolus:[.461,.886],airway:[.08,.41]})
  let last:Frame|undefined,previous:Observation
  const sample=(f:Frame):Observation=>{
    if(last===f) return previous
    const vital=drive(f.source)
    const physiology=data.sample(f.source)
    const {at}=physiology
    if(at.saturation!=null)vital.measured={saturation:at.saturation,oxygen:at.oxygen==null?undefined:at.oxygen/60,carbon:at.carbon==null?undefined:at.carbon/60}
    if(at.volume!=null && at.air!=null) {
      vital.lung.volume=at.volume
      vital.lung.airflow=at.air*1000
    }
    const progress=timing?fractionAt(f.source,timing):(f.source-run.start)/(run.horizon-run.start)
    const inspection=f.inspecting?f.view:undefined
    if(challenge) {
      last=f
      return previous=challenge.sample(f.body,physiology,progress,inspection,vital)
    }
    const {lung,heart}=vital
    const air=Math.abs(lung.airflow)<1?'Holding':lung.airflow>0?'Inhaling':'Exhaling'
    const muscle=inspection==='muscle'||inspection==='fibre'||!inspection&&mode==='effort'&&progress>=.59&&progress<.887
    const alveolar=inspection==='alveolus'||!inspection&&sections.alveolus &&
      progress>=sections.alveolus[0] && progress<=sections.alveolus[1]
    const pulse=heart.rate.toFixed(0)+' bpm'
    let cue='Heart · '+pulse
    const reading=run.channels[f.signal]
    const current=f.values[f.signal]
    const summary=reading.label+' · '+(current==null?'unavailable':current+' '+reading.unit)
    let detail=summary+'. '+run.track.note
    if(volume) {
      cue=air+' · '+Math.round(lung.volume).toLocaleString('en-US')+' mL'
      detail='The recorded volume is '+Math.round(lung.volume)+' mL. Airflow is '+at.air!.toFixed(2)+' L/s with inspiration positive. Cyan marks oxygen and amber marks carbon dioxide.'
      if(at.emg!=null) {
        cue=air+' · '+at.emg.toFixed(1)+' µV'
        detail='Surface EMG at the right lower ribs is '+at.emg.toFixed(2)+' µV RMS. Flow after drift correction is '+at.air!.toFixed(2)+' L/s. Volume has changed by '+Math.round(at.relative!)+' mL since the start. The sensors have separate clocks. Nerve activity is illustrative.'
      } else if(at.musclePressure!=null)detail+=' Modelled respiratory muscle pressure is '+at.musclePressure.toFixed(1)+' cmH₂O.'
    } else if(mode==='ventilation') {
      const rate=field('Breathing rate')?.values[f.row]
      cue=rate==null?cue:'Breathing · '+Math.round(rate*10)/10+' / min'
    }
    if(inspection) cue=places[inspection]??cue
    let effort:Observation['effort']
    if(active) {
      const used=active.values[f.row]
      const watts=field('Metabolic power')?.values[f.row]
      const external=work?.values[f.row]??at.work
      if(stride)vital.stride=stride(f.source)
      if(used!=null && watts!=null) effort={load:external??null,oxygen:used,power:watts}
      if(muscle) cue='Oxygen use · '+(used??'—')+' mL O₂/min'
      else if(!inspection&&f.view==='recovery') cue='Recovery · '+pulse
      detail='Whole-body oxygen use is '+used+' mL/min at '+watts+' W metabolic power. '+
        (external===0?'External work is zero. ':'')+'The muscle close-up illustrates a share of total extraction.'
      if(muscle) {
        const power=watts==null?'':' Power is '+watts+' W.'
        detail='Oxygen moves from blood to muscle and carbon dioxide returns. Whole-body oxygen use is '+used+' mL/min.'+power+
          (external===0?' The work has stopped.':external==null?' The recording has no contraction signal.':' The contraction illustrates the recorded workload.')+
          ' The local split and rhythm are representative.'
      } else if(inspection==='forearm')detail='This reference forearm has an arterial supply and venous return. The recording gives whole-body oxygen use only.'
      if(vital.work && vital.work.demand>lung.oxygen.metabolism*60+1)
        detail+=' This recording briefly exceeds the oxygen supply in the teaching model. The transfer shown is limited by delivery.'
    }
    if(!inspection&&active&&progress>=.16&&progress<.505){
      const breathing=at.oxygen!=null&&progress<.453
      cue=breathing?'Lungs · '+Math.round(at.oxygen!)+' mL O₂/min':'Oxygen use · '+active.values[f.row]+' mL O₂/min'
    }
    if(inspection==='joint'||!inspection&&active&&progress>=.505&&progress<.602) {
      cue='Knee'
      detail='The quadriceps pull through the tendon and kneecap to extend the lower leg. The patellar ligament carries this force to the tibia. The reference motion follows recorded periods of work. The joint angles and cadence are illustrative.'
    }
    if(altitude) {
      cue='Air pressure · '+Math.round(at.ambient!)+' mmHg'
      detail='Ambient pressure is '+Math.round(at.ambient!)+' mmHg. Recorded arterial oxygen saturation is '+(at.saturation!*100).toFixed(1)+'%. The pulse is '+pulse+'.'
      if(progress>.56)cue='Blood oxygen · '+(at.saturation!*100).toFixed(1)+'%'
    }
    if(alveolar && at.oxygen!=null&&at.carbon!=null) {
      cue='Alveolus · '+Math.round(at.alveolarO2!)+' mmHg O₂'
      detail='Alveolar oxygen pressure on the left is '+at.alveolarO2!.toFixed(1)+' mmHg. Whole-lung oxygen transfer is '+at.oxygen.toFixed(1)+' mL/min and carbon dioxide transfer is '+at.carbon.toFixed(1)+' mL/min. Positive values enter blood. Cyan marks oxygen and amber marks carbon dioxide.'+(altitude?' Ambient pressure is '+Math.round(at.ambient!)+' mmHg.':'')
    } else if(alveolar) {
      cue='Alveolus · Gas exchange'
      detail='Cyan tracks oxygen and amber tracks carbon dioxide. Blood passes from the pulmonary artery through the capillaries to a pulmonary vein. Gas transfer follows a modelled pressure gradient.'
    } else if(inspection==='heart') {
      const flow=at.output==null?'':' Recorded output is '+at.output.toFixed(2)+' L/min, equivalent to '+heart.stroke.toFixed(1)+' mL per beat.'
      detail=(at.emg!=null?'The illustrative pulse is ':'The pulse is ')+pulse+'.'+flow+' The four valves follow a reference pressure cycle.'
    }
    if(inspection==='diaphragm'||inspection==='phrenic'||inspection==='vagus'){
      const lead=inspection==='vagus'?'Blue impulses illustrate stretch information returning from the airways to the brainstem.':
        'Gold impulses illustrate motor signals from the neck to the diaphragm.'
      const source=at.emg!=null?' Surface EMG at the right lower ribs is '+at.emg.toFixed(2)+' µV RMS. The instruments have separate clocks.':
        at.musclePressure!=null?' Modelled respiratory muscle pressure is '+at.musclePressure.toFixed(1)+' cmH₂O.':''
      const control=vital.feedback&&!vital.feedback.measured?' Slower and faster CO₂ responses adjust breath size in the model.':''
      detail=lead+source+' Airflow is '+(lung.airflow/1000).toFixed(2)+' L/s with inspiration positive.'+control+' Nerve timing is illustrative.'
    }
    if(inspection==='motor')detail='The femoral nerve branches reach the quadriceps. Bursts follow the modelled contraction on each side. The source gives workload, without individual motor unit recordings.'
    const exchangeAtSkin=exchange(physiology,progress,inspection)
    if(exchangeAtSkin) {
      cue=exchangeAtSkin.cue
      detail=exchangeAtSkin.detail
      if(exchangeAtSkin.skin.kind==='thermal')vital.temperature=at.skin!
    }
    last=f
    return previous={mode,vital,progress,inspection,cue,detail,effort,physiology,surface:exchangeAtSkin?.skin}
  }
  return {sample,places:challenge?.places??places,sections:challenge?.sections??sections,stops:challenge?.stops,timing,source}
}

export function requestedPlace(depiction:Places|undefined,text:string) {
  if(!depiction) return
  const target=text.trim().toLowerCase().replace(/[!?.]+$/,'').replace(/(?<=[a-z])[-‐‑‒–—](?=[a-z])/g,' ')
    .replace(/^(?:(?:show|follow|see|focus on|go to|zoom into|zoom in on|highlight|inspect|take me to)(?: me)? )?(?:the )?/,'')
  if(molecularRequest(target)){
    if(depiction.places.molecule)return 'molecule'
    if(depiction.places.binding)return 'binding'
  }
  if(['enzyme','protein','protein structure','molecular target','active site','structural landmark'].includes(target)){
    if(depiction.places.protein)return 'protein'
    if(depiction.places.binding)return 'binding'
  }
  const aliases:Record<string,string>={
    'pituitary gland':'pituitary',ovaries:'ovary',testes:'testis',testicle:'testis','prostate gland':'prostate',womb:'uterus',
    'leydig cell':'steroid','leydig cells':'steroid','theca cells':'steroid','steroidogenic cells':'steroid','hormone release':'steroid',
    'phrenic nerve':'phrenic','vagal nerve':'vagus','vagus nerves':'vagus','vagal nerves':'vagus','pulmonary nerves':'vagus',
    'motor nerve':'motor','motor nerves':'motor','femoral nerve':'motor','femoral nerves':'motor','respiratory muscles':'diaphragm',
    bbb:'barrier','brain capillary':'barrier','blood brain barrier':'barrier','white blood cells':'leukocyte','white blood cell':'leukocyte','white cell':'leukocyte','immune cells':'leukocyte','white cells':'leukocyte',
    'immune cell':'leukocyte',neutrophil:'leukocyte','blood plasma':'plasma',blood:'plasma',bloodstream:'plasma',
    'fat cells':'adipose','body fat':'adipose','adipose tissue':'adipose','fat tissue':'adipose',
    'subcutaneous fat':'adipose','subcutaneous tissue':'adipose',fat:'adipose',knee:'joint',
    'cerebrospinal fluid':'csf',ventricles:'csf','peripheral vein':'infusion','injection site':'skin',patch:'skin',
    ldl:'lipoprotein',cholesterol:'lipoprotein','ldl particle':'lipoprotein','aorta':'artery','adipocytes':'adipose',
    swallowing:'swallow','intestinal absorption':'absorption','intestinal villi':'absorption','intestinal wall':'absorption','oesophagus':'swallow','esophagus':'swallow','small bowel':'gut','villi':'absorption','villus':'absorption','lymphatic vessel':'duct','thoracic duct':'duct','lymph node':'lymph','lacteals':'lacteal','adrenal gland':'adrenal','adrenal medulla':'medulla','beta cells':'islet','pancreatic islets':'islet','pancreatic islet':'islet','beta cell':'islet','sweat glands':'sweat','sweat gland':'sweat',sweating:'sweat',dermis:'skin',epidermis:'skin',airways:'airway',lung:'lungs',alveoli:'alveolus','gas exchange':'alveolus',
    'binding site':'binding',molecule:'binding',receptor:'binding',kidneys:'kidney',liver:'liver','vena cava':'vein','portal vein':'portal','blood pressure':'pressure','gastric gland':'gland',
    'proton pump':'gland','proton pumps':'gland','gastric pumps':'gland','small intestine':'gut',filtration:'glomerulus',
    'liver sinusoid':'sinusoid',conversion:'sinusoid','kidney tubule':'tubule','loop of henle':'tubule','thick ascending limb':'tubule','salt transporter':'carrier','neuromuscular junction':'junction',
    'air sac':'alveolus','lung capillary':'alveolus','muscle fibre':'fibre','muscle fiber':'fibre',fiber:'fibre','working muscle':'muscle',thigh:'muscle',quadriceps:'muscle'}
  if(target==='nerves'&&depiction.places.phrenic)return depiction.places.motor?'motor':'phrenic'
  if(depiction.places.channel&&['acetylcholine','acetylcholine receptor','receptor','binding site','muscle receptor'].includes(target))return 'channel'
  if(Object.hasOwn(depiction.places,target))return target
  const id=Object.hasOwn(aliases,target)?aliases[target]:target
  if(Object.hasOwn(depiction.places,id)) return id
  if(['villi','villus','intestinal villi','intestinal wall'].includes(target)&&depiction.places.villus)return 'villus'
  const key=term(target)
  if(depiction.terms&&Object.hasOwn(depiction.terms,key))return depiction.terms[key]
  return Object.keys(depiction.places).find(key=>depiction.places[key].toLowerCase().replace(/[–-]/g,' ')===target)
}
