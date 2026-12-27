import { Matrix4,Vector3 } from 'three'
import { approach,ease,type Framing } from '../atlas/journey.ts'
import type { RespiratoryPose } from '../heart/motion.ts'
import { angstrom,contact } from '../micro/apical.ts'
import { orientation,type TissueFrame } from '../micro/window.ts'

export function molecular(site:TissueFrame){
  const {center,basis}=contact(site,'gastric')
  const world=new Matrix4(),local=new Matrix4()
  const target=new Vector3()
  function follow(base:Framing,t:number,aspect:number,motion:RespiratoryPose){
    const amount=ease(t,.44,.539)*(1-ease(t,.628,.701))
    const phase=ease(t,.51,.62)
    world.multiplyMatrices(site.world,basis)
    local.copy(world).invert()
    target.set(0,-14+26*phase,3*phase).applyMatrix4(world)
    const span=238*Math.pow(.19,phase)*angstrom/Math.min(1,aspect**.64)
    const view=approach(base,motion.point(target),span,amount)
    const pose=orientation({...view,roll:base.roll},world,-.48+.73*phase,.097+.236*phase,amount)
    const weight=ease(amount,.395,.602)
    return {center,pose,world,local,weight,phase}
  }
  return follow
}
export type PumpMount=ReturnType<ReturnType<typeof molecular>>
