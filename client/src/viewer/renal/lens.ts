import {clearanceAt} from '../../player/transit.ts'
import {Vector3} from 'three'
import type {Frame} from '#player'
import {type Framing,approach,ease} from '../atlas/journey.ts'
import {proximal} from './paths.ts'
import {unit} from './site.ts'
import type {Renal} from './fit.ts'

export function renalWindow({view,progress:p,inspecting}:Pick<Frame,'view'|'progress'|'inspecting'>) {
  if(view==='glomerulus')return {weight:1,phase:.294}
  if(view==='tubule')return {weight:1,phase:.877}
  if(inspecting)return
  if(view==='liver'){
    const {kidney}=clearanceAt(p)
    return {weight:ease(kidney,.888,.955),phase:ease(kidney,.875,1)*.221}
  }
  if(view==='end')return {weight:1-ease(p,.387,.452),phase:.221+.779*ease(p,0,.382)}
}

export function objective(phase:number,aspect:number){
  const zoom=ease(phase,.523,.875)
  const yaw=-.42+.94*Math.min(.46,phase)+.375*zoom
  const pitch=.11+.08*zoom
  const k=ease(phase,.349,.849)
  const center=new Vector3(0,6-9*ease(phase,0,.225),0)
  center.lerp(proximal.getPointAt(.514*k),ease(phase,.33,.57))
  center.y-=4.56*zoom
  const wide=98-26*ease(phase,.02,.244)
  const span=wide*(20.84/wide)**zoom/Math.min(1,aspect**(.419+.084*zoom))
  return {center,span,yaw,pitch,zoom,shift:0}
}

export function renalPose(previous:Framing,site:Renal['sides'][number],frame:Frame,aspect:number){
  const p=frame.view==='liver'?clearanceAt(frame.progress).kidney:frame.progress
  const end=frame.view==='end'
  const window=renalWindow(frame)!
  const lens=objective(window.phase,aspect)
  const target=lens.center.applyMatrix4(site.world)
  const cover=1/Math.min(1,aspect)
  if(!end){
    const {bed,supply}=site.connected
    const gate=new Vector3()
    bed.sample(supply.t*ease(p,.835,.858),gate)
    if(p>.858)site.inlet.getPointAt(ease(p,.858,.917),gate)
    const pan=ease(p,.803,.849)
    gate.lerp(target,ease(p,.889,.947))
    const eye=approach(previous,target,lens.span*unit,ease(p,.82,.989),site.yaw+lens.yaw,lens.pitch)
    eye.center.lerpVectors(previous.center,gate,pan)
    return eye
  }
  const eye=approach(previous,target,lens.span*unit,1,site.yaw+lens.yaw,lens.pitch)
  const back=ease(p,.355,.437)
  const focus=proximal.getPointAt(.514+.486*back).applyMatrix4(site.world)
  const terminal=approach(eye,focus,.0011*cover,back,site.yaw+.12,.155)
  const t=ease(p,.428,.567)
  const rising=approach(terminal,site.tubule.getPointAt(t),.047*cover,ease(p,.416,.522),3.22,.14)
  return rising
}
