import { Vector3 } from 'three'
import type { Observation } from '../../simulation/activity.ts'
import { splitLimb } from '../../simulation/limb.ts'
import { approach, ease, type Framing } from '../atlas/journey.ts'
import { circulation } from './bed.ts'
import { muscleScale } from './connection.ts'
import { posePoint, type Posture } from './joints.ts'
import type { Unit } from './fit.ts'

export function muscleWindow(m?:Observation) {
  if(!m || m.mode!=='effort')return
  const arm=m.inspection==='forearm'
  if(m.inspection && !['joint','fibre','forearm','muscle'].includes(m.inspection))return
  const t=m.progress
  const phase=m.inspection?m.inspection==='fibre'?.53:-.65:(t-.676)/.141
  const weight=m.inspection?1:ease(t,.437,.536)*(1-ease(t,.876,.975))
  const knee=m.inspection?Number(m.inspection==='joint'):ease(t,.438,.517)*(1-ease(t,.582,.637))
  return {arm,phase,weight,knee}
}

export type MuscleWindow = NonNullable<ReturnType<typeof muscleWindow>>
export const axis = (unit:Unit)=>new Vector3(0,1,0).transformDirection(unit.frame)

export function approachMuscle(base:Framing,aspect:number,scene:MuscleWindow,tissue:Unit,stance?:Posture) {
  const {weight,phase:t,arm}=scene
  const scale=1/Math.min(1,aspect**.79)
  const direction=axis(tissue)
  const site=arm?tissue.site:posePoint(tissue.site,stance,'muscle')
  const core=tissue.site.clone().addScaledVector(direction,-.037)
  if(!arm){
    posePoint(core,stance,'muscle',core)
    core.lerp(posePoint(tissue.knee,stance,'patella_'+tissue.side),scene.knee)
  }
  const travel=approach(base,base.center,Math.max(base.span,1.03*scale),Math.sin(weight*Math.PI)**2)
  const wide=approach(travel,core,(arm?.255:.362-.179*scene.knee)*scale,weight,arm?-.3:.19+.8*scene.knee,.068)
  if(t<-.57||t>1.56) return wide
  const target=new Vector3()
  const entry=t<=.5
  if(entry)tissue.inlet.getPointAt(1-(1-ease(t,-.51,-.067))**2,target)
  else tissue.outlet.getPointAt(ease(t,1.084,1.47)**2,target)
  const close=ease(t,-.492,.151)*(1-ease(t,.865,1.5))
  if(!arm)posePoint(target,stance,'supply',target)
  const local=target.lerp(site,ease(t,-.13,.049)*(1-ease(t,.946,1.138)))
  const patch=approach(wide,local,.000215*scale,close,.035,-.02)
  const inspect=ease(t,.222,.457)*(1-ease(t,.64,.817))
  return approach(patch,site,.000059*scale,inspect,.105,.19)
}

export function muscleSample(base:Framing,aspect:number,unit:Unit,observation:Observation,focus:number,immersion:number,stance?:Posture){
  const frame=stance?stance.thigh(unit.side).multiply(unit.frame):unit.frame
  const {radius,length}=splitLimb(unit,observation.vital,observation.effort?.load)
  const {core}=circulation()
  const point=core.path.getPointAt(.5)
  const margin=core.radius+1.72
  point.addScaledVector(new Vector3(.8,0,.6),margin)
  const target=point.multiply(new Vector3(radius,length,radius)).applyMatrix4(frame)
  const cover=1/Math.min(1,aspect**.68)
  const middle=approach(base,new Vector3().setFromMatrixPosition(frame),.000137*cover,focus,.053,.12)
  return approach(middle,target,muscleScale*3.24*cover,immersion,.016,.027)
}
