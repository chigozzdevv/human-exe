import { Vector3 } from 'three'
import type { Snapshot } from '../molecular/inspection.ts'
import type { Anatomy } from './assets.ts'
import { approach,ease,type Framing } from './journey.ts'
import type { RespiratoryPose } from '../heart/motion.ts'
import { posePoint,type Posture } from '../muscle/joints.ts'
import { plasmaPort } from '../medicine/circuit.ts'
import { samplePort,sampleSite,type SampleSite } from '../molecular/sampling.ts'

const regions:Record<string,string>={
  mouth:'tongue',swallow:'esophagus',airway:'bronchi',alveolus:'lung_l',lungs:'lung_l',
  villus:'small_intestine',enterocyte:'small_intestine',absorption:'small_intestine',gut:'small_intestine',
  lacteal:'small_intestine',lymph:'small_intestine',gland:'stomach',duct:'veins_thorax',
  portal:'liver',sinusoid:'liver',hepatocyte:'liver',cyp:'liver',conversion:'liver',
  barrier:'brain',neuron:'brain',contact:'brain',cell:'brain',micrograph:'brain',synapse:'brain',
  receptor:'brain',adenosine:'brain',surface:'brain',capillary:'brain','cerebral-return':'brain',csf:'brain',
  kidney:'kidney_l',glomerulus:'kidney_l',tubule:'kidney_l',carrier:'kidney_l',ureter:'ureter_l',
  medulla:'adrenal_r',adrenal:'adrenal_r',islet:'pancreas',ovary:'ovary_l',testis:'testis_l',
  fibre:'quadriceps_l',muscle:'quadriceps_l',joint:'patella_l',motor:'quadriceps_l',
  junction:'quadriceps_l',channel:'quadriceps_l',adipose:'quadriceps_l',
  back:'brain',wide:'skin',end:'skin',run:'skin',recovery:'skin',peak:'skin',
  phrenic:'diaphragm',vagus:'nerve_vagus',artery:'aorta',blood:'heart',vein:'vena_cava_inferior',
  pressure:'upper_arm_muscles_l',forearm:'forearm_muscles_l',sweat:'forearm_muscles_l',
  leukocyte:'plasma',lipoprotein:'plasma',body:'skin',
}

function location({frame,observation:o,tracer,place}:Snapshot){
  if(frame.volume||frame.solute)return
  const v=o?.medicine??o?.visit
  const stage=o?.molecular
  let site=stage&&stage.weight>.5?stage.host:v?.site??o?.inspection
  if(!site&&tracer)site=frame.inspecting?frame.view:place??frame.view
  if(!site&&o?.surface&&o.surface.phase>=0&&o.surface.phase<=1)site='skin'
  if(!site&&o?.mode==='effort')site=o.progress>.59&&o.progress<.887?'muscle':o.progress<.5?'lungs':'body'
  if(!site&&o)site=o.mode==='pulse'?'heart':'lungs'
  if(!site)return
  if(site==='skin')return o?.surface?.kind==='injection'?'quadriceps_l':'forearm_muscles_l'
  if(site==='steroid')return frame.body==='female'?'ovary_l':'testis_l'
  if(site==='plasma'){
    if(o?.axis)return o.axis.matched?'gonadal':'caval'
    if(frame.view==='brain'&&tracer)return 'brain'
  }
  if(site==='blood'&&tracer&&frame.view==='blood'&&!frame.inspecting)return 'carotid_l'
  if(site==='binding'){
    if(o?.axis)return o.axis.matched?(o.axis.kind==='cycle'?'uterus':'prostate'):'vena_cava_inferior'
    const path=o?.exposure?.spec.areas
    const before=path&&path[path.indexOf('binding')-1]
    const effect=o?.medicine?.effect
    if(o?.binding?.cortical||o?.medicine?.binding?.cortical)return 'brain'
    if(before)site=before
    else if(effect==='glucose')site='kidney'
    else if(effect==='pressure')site='pressure'
    else if(effect==='pulse')site='heart'
    else if(effect==='aerosol')site='airway'
    else return
  }
  return regions[site]??site
}

function cranialDepth(location:string,shot:Snapshot){
  if(location!=='brain')return 0
  const site=shot.frame.inspecting?shot.frame.view:shot.place
  return shot.tracer&&site&&regions[site]==='brain'&&site!=='cerebral-return'?4.91:1
}

export type Crossing={
  from:string,to:string,shot:Snapshot,start:number,end:number,duration:number
  origin?:SampleSite,destination?:SampleSite
}

export function crossingFocus(route:Crossing,t:number){
  const departing=1-ease(t,.094,.414)
  const arriving=ease(t,.463,.897)
  const weight=Math.max(departing,arriving)
  const organ=departing?route.from:route.to
  const gut=['esophagus','stomach','small_intestine'].includes(organ)
  const heart=organ==='heart'
  const surface=organ==='skin'||organ==='brain'||gut||heart
  const reveal=surface||!weight?undefined:{organ,weight:.91*weight}
  return {reveal,gut:gut?weight:0,heart:heart?weight:0}
}

export function crossingFrame(route:Crossing,ms:number){
  const {from,to,start,end,duration}=route
  const same=from===to&&(start===end&&start===1||!route.destination&&!route.origin)
  const t=same?0:ease(ms,116+(start>1?835:0),duration-(end>1?835:0)+64)
  const enter=end>1?ease(ms,duration-855,duration+41):0
  const leave=start>1?1-ease(ms,85,912):0
  const depth=same?start+(end-start)*ease(ms,121,duration+60):
    start?1-ease(t,.04,.37)+(start-1)*leave:
    end?ease(t,.655,.96)+(end-1)*enter:0
  return {route,t,depth,weight:ease(ms,36,309)}
}

export function relocate(source:Snapshot,target:Snapshot):Crossing|undefined {
  const origin=sampleSite(source),destination=sampleSite(target)
  const from=origin?.organ??location(source),to=destination?.organ??location(target)
  if(!from||!to)return
  const start=origin?.blood?0:cranialDepth(from,source),end=destination?.blood?0:cranialDepth(to,target)
  if(from===to&&start===end&&!destination&&!origin)return
  const duration=(from===to?948:1160)+(from!==to&&(start>1||end>1)?835:0)
  const {frame,tracer,observation:o}=source
  const observation=o&&{mode:o.mode,progress:o.progress,inspection:'body',vital:o.vital,gut:o.gut,
    colorant:o.medicine??o.colorant,cue:o.cue,detail:o.detail}
  const body={...frame,volume:undefined,solute:undefined,view:'body',inspecting:true,pose:{pitch:0,yaw:0,zoom:1}}
  return {from,to,start,end,duration,origin,destination,shot:{frame:body,tracer,observation}}
}

function region(a:Anatomy,id:string,aspect:number,base:Framing,stance?:Posture,breathing?:RespiratoryPose){
  const stretch=1/Math.min(1,aspect**.77)
  if(a.vessels){
    if(id==='plasma'||id==='infusion')return {center:plasmaPort(id).location(a.vessels),span:.141*stretch}
    if(id==='gonadal'||id==='caval')return {center:plasmaPort('plasma',{matched:id==='gonadal'}).location(a.vessels),span:.164*stretch}
  }
  const bounds=a.bounds.get(id)
  if(!bounds||id==='skin')return base
  const {x,y,z}=bounds.getSize(new Vector3())
  const size=Math.max(.104,Math.min(.405,1.4*Math.max(x,y,z)))
  const rest=bounds.getCenter(new Vector3())
  const center=id==='quadriceps_l'||id==='patella_l'?posePoint(rest,stance,id):breathing?.point(rest)??rest
  return {center,span:size*stretch}
}

function bearing(part:string){
  return part==='kidney_l'?2.73:part==='kidney_r'?-2.73:part==='ureter_l'||part==='bladder'?3.06:0
}

export function landing(start:Framing,target:Framing,progress:number,zoom:number){
  if(target.span<start.span*.45||target.center.distanceTo(start.center)>.67*start.span)return target
  const phase=ease(progress,.04,.94)
  if(phase>=1)return target
  const pose=approach(start,target.center,target.span,phase,target.yaw,target.pitch)
  pose.span*=zoom
  pose.shift+=target.shift*phase
  return pose
}

export function samplePose(a:Anatomy,aspect:number,site?:SampleSite,breathing?:RespiratoryPose){
  if(!a.vessels||!site)return
  const port=samplePort(site,a.vessels)
  if(!port)return
  const p=new Vector3()
  const radius=a.vessels.branches[port.index].sample(port.fraction,p)
  const center=breathing?.point(p)??p
  const span=Math.max(radius*6,.034)/Math.min(1,aspect**.68)
  return {center,span,yaw:bearing(site.organ),pitch:0,shift:0,port}
}

export function crossingPose(a:Anatomy,base:Framing,aspect:number,path:Crossing,t:number,stance?:Posture,breathing?:RespiratoryPose):Framing {
  const start=region(a,path.from,aspect,base,stance,breathing)
  const end=region(a,path.to,aspect,base,stance,breathing)
  const distance=start.center.distanceTo(end.center)
  const widen=Math.min(1,distance*1.75)/Math.min(1,aspect**.55)
  const outer=Math.max(start.span,end.span,widen)
  const phase=ease(t,.181,.874)
  const span=outer*(start.span/outer)**(1-ease(t,.023,.486))*(end.span/outer)**ease(t,.551,.99)
  const center=start.center.clone().lerp(end.center,phase)
  const heading=bearing(path.from),turn=bearing(path.to)-heading
  const yaw=heading+Math.atan2(Math.sin(turn),Math.cos(turn))*ease(t,.06,.981)+.15*Math.sin(2*Math.PI*phase)
  const pitch=-.062*Math.sin(Math.PI*phase)
  const focus=ease(t<.5?1-t:t,.726,1)
  const sample=focus&&samplePose(a,aspect,t<.5?path.origin:path.destination,breathing)
  if(sample){
    center.lerp(sample.center,focus)
    return {center,span:span*(sample.span/span)**focus,yaw,pitch,shift:0}
  }
  return {center,span,yaw,pitch,shift:0}
}
