import {Vector3} from 'three'
import type {Frame} from '#player'
import {type Framing,approach,ease} from '../atlas/journey.ts'
import {proximal} from './paths.ts'
import {type Site,unit} from './site.ts'

export function renalWindow({view,progress:p,inspecting}:Pick<Frame,'view'|'progress'|'inspecting'>) {
  if(view==='glomerulus')return {weight:1,phase:.294}
  if(view==='tubule')return {weight:1,phase:.877}
  if(inspecting)return
  if(view==='liver')return {weight:ease(p,.888,.955),phase:ease(p,.875,1)*.221}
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

export function renalPose(previous:Framing,site:Site,frame:Frame,aspect:number){
  const p=frame.progress
  const end=frame.view==='end'
  const window=renalWindow(frame)!
  const lens=objective(window.phase,aspect)
  const target=lens.center.applyMatrix4(site.world)
  const cover=1/Math.min(1,aspect)
  const kidney=approach(previous,site.tuft,.027*cover,end?1:ease(p,.796,.858),site.yaw-.33,.07)
  const eye=approach(kidney,target,lens.span*unit,end?1:ease(p,.843,.943),site.yaw+lens.yaw,lens.pitch)
  if(!end)return eye
  const back=ease(p,.355,.437)
  const focus=proximal.getPointAt(.514+.486*back).applyMatrix4(site.world)
  const terminal=approach(eye,focus,.0011*cover,back,site.yaw+.12,.155)
  const t=ease(p,.428,.567)
  const rising=approach(terminal,site.tubule.getPointAt(t),.047*cover,ease(p,.416,.522),3.22,.14)
  return rising
}
