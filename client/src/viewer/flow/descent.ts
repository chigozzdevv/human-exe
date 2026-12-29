import { MathUtils, Matrix4, Quaternion,Vector3 } from 'three'
import type { Frame } from '#player'
import { approach,cranialExit,ease,type Framing } from '../atlas/journey.ts'
import { bridgeCamera } from '../micro/barrier.ts'
import type { cerebral } from './cerebral.ts'
import { bend,lumenCamera } from './lumen.ts'
import { closeup } from './windows.ts'

type Head=ReturnType<typeof cerebral>
const {lerp}=MathUtils
const up=new Vector3(0,1,0),zero=new Vector3()
function turn(dir:Vector3){
  return new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(dir,zero,up))
}

function framed({center,span,yaw,pitch}:Framing,rotation:Matrix4){
  const facing=turn(new Vector3().setFromSphericalCoords(1,Math.PI/2-pitch,yaw))
  const orientation=new Quaternion().setFromRotationMatrix(rotation).multiply(facing)
  return {center:center.applyMatrix4(rotation),span,orientation}
}

function exitWindow(progress:number,aspect:number,head:Head){
  const t=ease(progress,.137,.603)
  const width=1/Math.min(1,aspect**.51)
  const span=11.9*width*Math.pow(430,t)
  const center=head.stem.drain(progress)
  center.lerp(zero,ease(progress,.358,.581))
  return {center,span,yaw:1.51,pitch:.1,shift:0}
}

export function withdrawal(base:Framing,progress:number,aspect:number,head:Head){
  if(progress>=cranialExit.whole)return base
  const view=exitWindow(progress,aspect,head)
  const center=view.center.applyMatrix4(head.route.world)
  return approach(base,center,view.span*1e-6,1-ease(progress,cranialExit.blend[1],cranialExit.whole),view.yaw,view.pitch)
}

export function descent(head:Head,frame:Pick<Frame,'view'|'progress'|'inspecting'>,depth:number,aspect:number){
  const {sampled,route}=head
  if(!sampled||!route.projection||frame.inspecting)return
  const reverse=frame.view==='wide',progress=frame.progress
  if(reverse?progress>cranialExit.blend[1]:frame.view!=='brain'||progress<.604)return
  const lens=closeup(frame)!
  const end=framed(bridgeCamera(sampled,aspect,lens.phase),route.projection)
  if(reverse){
    const t=ease(progress,.13,.201)
    const view=exitWindow(progress,aspect,head)
    const rotation=new Matrix4().extractRotation(route.world).invert()
    const root=framed({...view,center:zero.clone()},rotation)
    const center=end.center.lerp(view.center,t)
    const span=lerp(end.span,view.span,t)
    const orientation=end.orientation.slerp(root.orientation,ease(progress,.157,.466))
    return {center,span,orientation,fov:2,opening:1,detail:1-ease(progress,.28,.4),reverse}
  }
  const s=MathUtils.clamp((progress-.604)/.301,0,1)
  const eye=new Vector3(),target=new Vector3()
  const entry=lumenCamera(Math.min(depth,3),aspect,eye,target)
  const first=turn(eye.clone().sub(target))
  const fov0=40+36*entry.inside
  const span0=eye.distanceTo(target)*2*Math.tan(fov0*Math.PI/360)/entry.zoom
  const roll=ease(s,.162,.54),travel=ease(s,0,.185)
  const reveal=ease(s,.381,.805),zoom=ease(s,.56,.99)
  const fov=lerp(fov0,37,roll)-35*zoom
  const angular=turn(new Vector3(-.36,-.13,1))
  const orientation=first.slerp(angular,roll).slerp(end.orientation,ease(s,.48,.99))
  const reach=1/Math.min(1,aspect**.54)
  const center=target.clone()
  center.x+=528*ease(s,.04,.566)
  center.y=lerp(center.y,bend(center.x),travel)*(1-roll)+28*roll
  center.z=-38*roll
  const focus=new Vector3(973,39,-67)
  center.lerp(focus,reveal)
  const span=lerp(span0,305*reach,roll)
  const height=span*Math.pow(end.span/span,zoom)
  center.lerp(end.center,1-(1-zoom)*height/span)
  return {center,span:height,orientation,fov,opening:ease(s,.126,.293),detail:ease(s,.577,.779),reverse}
}

export type Descent=NonNullable<ReturnType<typeof descent>>
