import { Vector3 } from 'three'
import type { Snapshot } from '../molecular/inspection.ts'
import type { Anatomy } from './assets.ts'
import { approach,ease,type Framing } from './journey.ts'
import type { RespiratoryPose } from '../heart/motion.ts'
import { posePoint,type Posture } from '../muscle/joints.ts'
import { plasmaPort } from '../medicine/circuit.ts'
import { renalSite,samplePort,sampleSite,visibleSample,type SampleSite } from '../molecular/sampling.ts'
import { renalSampleWindow } from '../micro/contour.ts'
import { orientation } from '../micro/window.ts'
import type { Renal } from '../renal/fit.ts'
import type { Chest } from '../chest/fit.ts'
import { landmark } from '../liver/lobule.ts'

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

function cranialDepth(location:string,shot:Snapshot,site?:SampleSite){
  if(site?.blood)return 0
  if(site?.medium==='cortical')return 5
  if(location!=='brain')return 0
  const view=shot.frame.inspecting?shot.frame.view:shot.place
  return shot.tracer&&view&&regions[view]==='brain'&&view!=='cerebral-return'?4.91:1
}

export type Crossing={
  from:string,to:string,shot:Snapshot,start:number,end:number,duration:number
  origin?:SampleSite,destination?:SampleSite,local?:ReturnType<typeof visibleSample>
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

function tissueTime(site?:SampleSite){
  if(!site||site.blood||site.medium==='cortical'||site.medium==='leukocyte')return 0
  if(site.medium==='muscle'||site.medium==='adipose')return 920
  return site.medium==='tubule'||site.medium==='interstitium'?817:543
}

export function crossingFrame(route:Crossing,ms:number,immersion=0){
  const {from,to,start,end,duration}=route
  if(route.local)return {route,t:1,depth:end,site:route.destination,immersion,weight:1}
  const same=from===to&&(start>0&&end>0||!route.destination&&!route.origin)
  const head=tissueTime(route.origin),tail=tissueTime(route.destination)
  const t=same?0:ease(ms,head+116+(start>1?835:0),duration-tail-(end>1?835:0)+64)
  const tissue=tail&&ms>duration-tail?{site:route.destination!,focus:ease(ms,duration-tail,duration+176)}:
    head&&ms<head+116?{site:route.origin!,focus:1-ease(ms,69,head+116)}:undefined
  const enter=end>1?ease(ms,duration-tail-855,duration-tail):0
  const leave=start>1?1-ease(ms,head+85,head+912):0
  const depth=same?start+(end-start)*ease(ms,head+121,duration-tail):
    start?1-ease(t,.04,.37)+(start-1)*leave:
    end?ease(t,.655,.96)+(end-1)*enter:0
  const site=ms<=0&&route.origin?route.origin:route.destination
  return {route,t,depth,tissue,site,immersion,weight:ease(ms,36,309)}
}

export function relocate(source:Snapshot,target:Snapshot):Crossing|undefined {
  const origin=sampleSite(source),destination=sampleSite(target)
  const from=origin?.organ??location(source),to=destination?.organ??location(target)
  if(!from||!to)return
  const lens=source.observation?.molecular
  const site=lens?.weight?lens.host:source.observation?.medicine?.site??source.observation?.visit?.site
  const cortex=!origin&&destination&&!destination.blood&&destination.medium==='cortical'&&
    from==='brain'&&(site==='barrier'||site==='neuron'||site==='micrograph'||site==='synapse')
  const start=cortex?5:cranialDepth(from,source,origin),end=cranialDepth(to,target,destination)
  if(from===to&&start===end&&!destination&&!origin)return
  const local=destination&&visibleSample(source,destination)
  const adjacent=from===to&&start>1&&end>1&&Math.abs(start-end)<.12
  const across=from!==to||!start||!end
  const duration=local?0:adjacent?319:(from===to?948:1160)+
    (across&&(start>1||end>1)?835:0)+tissueTime(origin)+tissueTime(destination)
  const {frame,tracer,observation:o}=source
  const observation=o&&{mode:o.mode,progress:o.progress,inspection:'body',vital:o.vital,gut:o.gut,
    colorant:o.medicine??o.colorant,cue:o.cue,detail:o.detail}
  const body={...frame,volume:undefined,solute:undefined,view:'body',inspecting:true,pose:{pitch:0,yaw:0,zoom:1}}
  return {from,to,start,end,duration,origin,destination,local,shot:{frame:body,tracer,observation}}
}

export type RouteFrame=ReturnType<typeof crossingFrame>

export function tissuePose(a:Anatomy,base:Framing,surface:Pick<RouteFrame,'tissue'>,aspect:number,breathing:RespiratoryPose,
  renal?:Renal,chest?:Chest):Framing{
  const {tissue}=surface
  if(!tissue)return base
  const {site,focus}=tissue
  if(site.blood)return base
  const {medium,organ}=site
  const cover=1/Math.min(1,aspect**.64)
  if(a.scale==='brain'){
    if(medium!=='csf')return base
    const bounds=a.bounds.get('ventricles')
    if(!bounds)return base
    return approach(base,bounds.getCenter(new Vector3()),bounds.getSize(new Vector3()).length()*.62*cover,focus)
  }
  if(a.scale!=='body'||organ==='brain')return base
  const location=renalSite(site,renal)
  if(location){
    const {wall,kidney,lumen}=location
    const enter=ease(focus,0,.69)
    const open=ease(focus,.45,1)
    const nephron=approach(base,breathing.point(wall.center),.0059*cover,enter,kidney.yaw,.071)
    const {origin,span,pitch}=renalSampleWindow(lumen,wall)
    const p=origin.applyMatrix4(wall.world)
    const ready=approach(nephron,breathing.point(p),span*1e-6*cover,open)
    return orientation(ready,wall.world,0,pitch,ease(open,.018,.9))
  }
  const lung=chest?.sides.find(l=>organ==='lung_'+l.side[0])
  if(lung){
    const sac=medium==='alveolus'
    const p=sac?lung.site:lung.airway.path.getPointAt(.5)
    return approach(base,breathing.point(p),cover*(sac?.009:.021),focus)
  }
  const point=medium==='hepatic'&&a.vessels?breathing.point(landmark(a.vessels)):base.center
  return approach(base,point,Math.min(base.span*.19,.026*cover),focus)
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
