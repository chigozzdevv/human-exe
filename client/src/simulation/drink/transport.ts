import { clearanceAt,hepaticSite,passageAt,intestinalPhase,corticalSite } from '../../player/transit.ts'
import type { Frame } from '#player'
import { circuit, exposure } from '../circulation.ts'
import { type Balance,profile } from '../oral.ts'
import { receptorPose } from '../sites.ts'
import type { AnalyticRun } from '#simulation'
import { cadence,distribution, type Transport } from '../transport.ts'

export function drinkRoute({name,notes}:AnalyticRun['chemistry'],from:string|undefined,to:string,blood:boolean):[string,string]|undefined {
  const entry=`${name} enters intestinal capillaries and travels through the portal vein to the liver.`
  const lungs='Blood flows through the right heart and lungs to the left heart.'
  const carotid='From the aorta, the camera follows the left carotid artery to the brain.'
  const exchange=notes.exchange
  if(to==='brain'){
    if(from==='heart')return ['heart-to-brain',lungs+' '+carotid+(blood?'':' '+exchange)]
    if(from==='liver')return ['blood',lungs+' '+carotid]
    if(from==='artery')return ['carotid',carotid]
    if(from==='blood'||from==='plasma')return blood?['carotid',carotid]:['barrier',exchange]
    if(!from||from==='gut')return blood?['blood',lungs+' '+carotid]:['gut-to-brain',[entry,lungs,carotid,exchange].join(' ')]
  }
  if(to==='kidney'&&(!from||from==='liver'))
    return ['recirculation','Blood leaves the liver through the hepatic veins. '+lungs+' The aorta supplies the kidneys through the renal arteries.']
  if(to==='barrier'&&!from&&!blood)return ['barrier',exchange]
  if(to==='blood'&&(!from||from==='gut')&&!blood)return ['absorption',entry]
  if(to==='liver'&&(!from||from==='gut'))return ['portal',blood?'The portal vein carries blood from the intestine to the liver.':entry]
  if(to==='lungs'&&(!from||from==='heart'))return ['lungs','The right ventricle pumps blood to the lungs through the pulmonary arteries.']
}

export function drinkTransport(frame:Frame,liquid?:{dark:string,light:string}): Transport {
  const { minutes, run, values } = frame
  if(run.track) throw TypeError('Expected a dissolved substance')
  const {halfLife,parameters,chemistry}=run
  const field=run.field?.(minutes)
  const levels = field?.levels ?? Float32Array.from(circuit,e => exposure(e.index,minutes,halfLife,frame.body,parameters.absorptionPerHour))
  return {
    minutes, seconds:minutes*60,motion:cadence(profile.motion,minutes*60), halfLife, dose:run.parameters.dose, ...distribution(levels),
    reaction:chemistry.reaction,enzyme:chemistry.enzyme,liquid:liquid??parameters.liquid,field, balance: field ? values as Balance : undefined,
    gut:values.gut!, systemic:values.systemic!, removed:values.removed!, rate:values.rate!,
  }
}

export function drinkPlace(frame:Frame) {
  const {view,progress:p,values}=frame
  const cortical=corticalSite(frame)
  if(cortical)return cortical
  if(frame.inspecting||values.brain==null)return view
  if(view==='body')return values.esophagus!>0?'swallow':values.stomach!>0?'stomach':'body'
  if(view==='gut'){
    const phase=intestinalPhase(p)
    return phase<.21?'gut':phase<.37?'villus':phase<.68?'enterocyte':'portal'
  }
  if(view==='blood')return passageAt(p).place
  if(view==='brain')return p<.32?'brain':p<.713?'plasma':p<.881?'capillary':'barrier'
  if(view==='wide'&&p>=.201&&p<.626)return 'cerebral-return'
  if(view==='back'&&p>.4||view==='wide'&&p<.201||view==='cell'&&p<.44)return 'barrier'
  if(view==='liver'){
    const {hepatic:u,kidney,passage}=clearanceAt(p)
    if(passage)return passage.place
    if(u<.802)return hepaticSite(u)
    return kidney<.89?'kidney':'glomerulus'
  }
  if(view==='end')return p<.164?'glomerulus':p<.46?'tubule':p<.597?'kidney':p<.748?'ureter':p<.84?'bladder':'body'
  return view
}

export function drinkReference(frame:Frame) {
  if(frame.run.track)return
  const place=drinkPlace(frame)
  if(place==='receptor'||place==='adenosine')return receptorPose(frame)
  if(Object.hasOwn(frame.run.chemistry.sites,place))return place
}

export function drinkFocus(frame:Frame,replay=false) {
  const hepatic=['liver','sinusoid','hepatocyte','conversion'].includes(drinkPlace(frame))
  const key=hepatic?'cyp':drinkReference(frame)??'receptor'
  return replay ? key==='cyp'?'transformation':'binding' : key
}

export function drinkCue(frame:Frame) {
  if(frame.run.track)throw TypeError('Expected a dissolved substance')
  const {name,productName,notes}=frame.run.chemistry
  const { view, progress:p, inspecting, minutes, values } = frame
  const cortical=corticalSite(frame)
  if(cortical==='micrograph')return 'Electron micrograph · H01'
  if(cortical==='surface')return 'Neuron · Cell membrane'
  const balance=values.brain!=null
  if (balance) {
    if(view==='synapse')return 'Cortical synapse · H01'
    if(view==='swallow')return 'Oesophagus · '+values.esophagus!.toFixed(2)+' mg'
    if(view==='barrier') return 'Blood–brain barrier'
    if(!inspecting&&view==='wide'&&p>=.201&&p<.626)return 'Brain · Venous return'
    if(!inspecting&&view==='brain'&&p>=.713)return p<.881?'Brain · Capillaries':'Blood–brain barrier'
    if((view==='back'&&p>.4||view==='wide'&&p<.201)&&!inspecting)return 'Blood–brain barrier'
    if(view==='cell'&&!inspecting&&p<.44&&values.exchange!<0)return `${name} returns to blood`
    if(view==='gut'&&!inspecting){
      const phase=intestinalPhase(p)
      if(phase<.21)return 'Small intestine · Transit'
      if(phase<.37)return 'Intestinal villus'
      if(phase<.68)return `Intestine · ${name} enters blood`
      return 'Mesenteric vein → portal vein'
    }
    if(view==='villus')return 'Intestinal villus'
    if(view==='enterocyte') return 'Intestinal lining · Uptake'
    if(view==='heart') return 'Heart · Four chambers'
    if(view==='lungs') return 'Lungs · Gas exchange'
    if(view==='stomach') return !inspecting && p>.61 ? 'Stomach · Emptying' : 'Stomach · '+values.gastricMl!.toFixed(0)+' mL'
    if(view==='glomerulus'||!inspecting&&(view==='end'&&p<.164||view==='liver'&&clearanceAt(p).kidney>=.89)) return 'Glomerulus · Filtration'
    const liver=view==='liver'&&!inspecting?drinkPlace(frame):view
    if(liver==='sinusoid')return 'Liver · Sinusoid'
    if(liver==='hepatocyte')return 'Liver cell · Reticulum'
    if(liver==='cyp')return notes.enzymeLabel
    if(view==='conversion')return `Liver · ${productName}`
    if(liver==='conversion'&&clearanceAt(p).hepatic>.746)return 'Liver · Venous return'
    if(view==='liver'&&!inspecting&&clearanceAt(p).passage)return 'Blood · Liver to kidneys'
    if(view==='tubule'||view==='end'&&!inspecting&&p>=.164&&p<.46)return 'Tubule · Return to blood'
    if(view==='ureter') return 'Ureters · Drainage'
    if(view==='bladder') return 'Bladder · Storage'
    if(view==='end' && !inspecting && p>=.46 && p<.84)
      return p<.597?'Kidney · Collecting urine':p<.748?'Ureter · Drainage':'Bladder · Storage'
    if(view==='kidney'||view==='liver'&&!inspecting&&drinkPlace(frame)==='kidney'||view==='end'&&p<.46)
      return 'Kidneys · Filtration and return'
    if(view==='body' && !inspecting) return values.esophagus!>0 ? 'Oesophagus · Swallowing' :
      values.stomach!>0 ? 'Stomach · Mixing' : 'First sip'
    if(view==='end') return (minutes/60).toFixed(1).replace(/\.0$/,'')+' h · '+values.systemic!.toFixed(1)+' mg unchanged'
  }
  switch (view) {
    case 'body': return inspecting ? `${name} in the body` : p<.6 ? `${name} · Swallowing` : 'Stomach · Mixing'
    case 'gut': return !inspecting && p>.85 ? 'Portal vein → liver' : `Intestine · ${name} enters blood`
    case 'blood': return inspecting ? `${name} in circulation` : passageAt(p).label
    case 'brain': return inspecting || p<.32 ? 'Brain · Blood supply' : p<.8 ? `${name} in plasma` : 'Blood–brain barrier'
    case 'cell': return !inspecting && p<.44 ? `${name} enters brain tissue` : 'Brain tissue · Near a neuron'
    case 'surface': return 'Neuron · Cell membrane'
    case 'adenosine': return notes.agonist
    case 'receptor':
      return receptorPose(frame)==='adenosine'?notes.agonist:notes.antagonist
    case 'liver': {
      const phase=balance?clearanceAt(p).hepatic:p
      if(inspecting||phase<.34||phase>.9)return `Liver · ${name} breakdown`
      return phase<.611?notes.reaction:`Liver · ${productName} forms`
    }
    case 'end': return (minutes/60).toFixed(1).replace(/\.0$/,'')+' h · '+(values.gut!+values.systemic!).toFixed(1)+' mg left'
    case 'back': return 'Brain tissue'
    default: return `${name} in circulation`
  }
}

export function drinkDetail(frame:Frame) {
  if(frame.run.track)throw TypeError('Expected a dissolved substance')
  const {name,substance,product,notes}=frame.run.chemistry
  const cortical=corticalSite(frame)
  if(cortical==='micrograph')return notes.micrograph
  if(cortical==='surface')return notes.membrane
  if(frame.view==='synapse')return `The teal axon meets the peach neuron at a contact classified as inhibitory in H01. This is a structural reference. It does not locate receptors or measure ${substance}.`
  const {view,progress:p,inspecting,values,run}=frame
  if(values.brain!=null) {
    const b=values as Balance
    const fmt=(v:number)=>v.toFixed(2)
    if(view==='liver'&&!inspecting){
      const {passage}=clearanceAt(p)
      if(passage)return passage.action+` Gold follows ${substance} and violet follows its breakdown products. The model has `+fmt(b.blood)+` mg of ${substance} in circulation.`
    }
    if(view==='glomerulus'||!inspecting&&(view==='end'&&p<.164||view==='liver'&&clearanceAt(p).kidney>=.89))
      return 'From both kidneys, '+b.filtered.toFixed(3)+` mg/min of ${substance} enters filtrate. Violet marks products. Blood cells stay inside the capillaries. The capsule and filtrate motion are illustrative.`
    if(view==='tubule'||view==='end'&&!inspecting&&p>=.164&&p<.46)
      return `Gold follows unchanged ${substance}. Across both kidneys, `+b.returned.toFixed(3)+' mg/min returns to blood and '+b.drainage.toFixed(4)+' mg/min travels on to the collecting system. The crossing represents the whole tubule. Violet combines the products.'
    if(view==='ureter'||view==='bladder'||view==='end'&&!inspecting&&p>=.46&&p<.84)
      return 'The ureters carry '+(b.ureterParent+b.ureterProduct).toFixed(3)+' mg equivalent. The bladder holds '+fmt(b.bladder)+' mg equivalent. The run has voided '+fmt(b.outside)+' mg equivalent.'
    if(view==='kidney'||view==='liver'&&!inspecting&&drinkPlace(frame)==='kidney'||view==='end'&&p<.46)
      return 'The kidney filters '+b.filtered.toFixed(3)+` mg/min of ${substance} and returns `+b.returned.toFixed(3)+' mg/min. The bladder holds '+fmt(b.bladder)+` mg in ${substance} equivalents, including products.`
    if(view==='heart') return 'Valves open when pressure upstream exceeds pressure downstream. Follow blood from the right heart through the lungs and back to the left heart.'
    if(view==='lungs') return `Oxygen enters pulmonary blood as carbon dioxide leaves. This resting gas exchange continues while the blood carries dissolved ${substance}.`
    if(view==='swallow'||view==='body'||view==='stomach') return fmt(b.pending)+' mg is still in the cup, '+fmt(b.esophagus)+' mg is in transit and '+fmt(b.stomach)+' mg is in the stomach. The liquid level includes the initial contents.'
    if(view==='gut'||view==='villus'||view==='enterocyte') return fmt(b.lumen)+' mg is in the intestinal lumen and '+fmt(b.wall)+' mg is in its lining. The model transfers '+b.uptake.toFixed(3)+' mg/min to portal blood.'
    if(view==='blood'&&!inspecting) return passageAt(p).action+' Blood throughout the body holds '+fmt(b.blood)+` mg of ${substance}.`
    if(view==='blood') return fmt(b.blood)+` mg is in the circulating blood. Gold follows dissolved ${substance} and violet traces downstream products.`
    if(view==='brain'&&!inspecting&&p>=.32&&p<.713)
      return `The arteriole carries plasma toward the brain’s capillaries. Gold traces ${substance} dissolved in the plasma. Particle speed and spacing are illustrative.`
    if(view==='brain'&&!inspecting&&p>=.713&&p<.881)
      return `The branching capillaries lead into a human tissue sample from H01. The model distributes blood across fitted branches. The scan records vessel shape, with no speed or ${substance} measurement.`
    if(view==='wide'&&!inspecting&&p>=.201&&p<.626)
      return `Venules collect the blood leaving this capillary network. Gold follows dissolved ${substance} in blood returning toward the heart. Model brain tissue still holds `+fmt(b.brain)+' mg.'
    if(drinkPlace(frame)==='barrier'||view==='brain'||view==='cell'&&!inspecting&&p<.44) return 'Model brain tissue holds '+fmt(b.brain)+' mg. Net transfer is '+Math.abs(b.exchange).toFixed(4)+' mg/min '+(b.exchange>=0 ? 'into tissue.' : 'back to blood.')+' There is no brain concentration measured in this person.'
    const liver=view==='liver'&&!inspecting?drinkPlace(frame):view
    if(liver==='hepatocyte')return notes.hepatocyte
    if(liver==='cyp')return notes.enzyme
    if(liver==='sinusoid')return 'Portal and arterial blood mix in the liver. The model currently converts '+b.formation.toFixed(3)+' mg/min across the liver. The local split is illustrative.'
    if((view==='liver'||view==='conversion')&&!run.track&&run.brainPeak!=null)
      return 'The liver has converted '+fmt(b.converted)+` mg of ${substance}. The model now holds `+fmt(b.primaryMass)+` mg of ${product} in blood and tissues. Other products are grouped together.`
    if(view==='liver'||view==='conversion') return 'The liver has converted '+fmt(b.converted)+` mg. The violet structure shows one pathway to ${product}. The circulation model pools downstream products.`
    if(view==='end') return fmt(b.systemic)+' mg is in blood and tissues. The model has transformed '+fmt(b.converted)+' mg. Urine holds '+fmt(b.bladder)+' mg equivalent, and '+fmt(b.outside)+' mg equivalent has left the body.'
  }
  const systemic=values.systemic!.toFixed(1), gut=values.gut!.toFixed(1)
  const barrier=notes.barrier
  switch (view) {
    case 'body': return inspecting ? systemic+' mg is in the systemic compartment. Gold traces circulation.' :
      `The gold follows ${substance} in a ${run.parameters.dose} mg example. The drink moves down the oesophagus and spreads in the stomach. The model combines the stomach and intestine into one gut compartment.`
    case 'gut': return `${name} passes through the intestinal lining into blood. The portal vein carries it to the liver. `+gut+' mg remains in the gut model.'
    case 'blood': return `Follow one route through the liver, right heart, lungs and left heart into the arteries. ${name} circulates along many branches at once. `+systemic+' mg is systemic.'
    case 'brain': return inspecting || p<.32 ? 'The carotid arteries supply the brain. The gold shows relative tracer levels in the circulation. The model has no brain concentration.' :
      p<.8 ? `The red discs are blood cells. Gold traces dissolved ${substance} in the surrounding plasma. The cells and tracer move at demonstration speed.` : barrier
    case 'cell': return !inspecting && p<.44 ? barrier : `Gold traces an illustrative path from a capillary toward a neuron in a separate H01 tissue sample. There is no ${substance} reading for this cell.`
    case 'surface': return notes.surface
    case 'adenosine': return notes.adenosine
    case 'receptor':
      if(receptorPose(frame)==='adenosine')return notes.activation
      return notes.inhibition
    case 'liver': return notes.conversion+' The model estimates whole-body removal at '+values.rate!.toFixed(1)+` mg/h. It does not calculate a ${product} level.`
    case 'end': return 'With a '+run.halfLife+' h half-life, '+systemic+' mg is systemic, '+gut+' mg remains in the gut and '+values.removed!.toFixed(1)+' mg has been removed. These are model estimates.'
    default: return `The camera is pulling back as time advances. ${name} continues to circulate and the model tracks its removal.`
  }
}
