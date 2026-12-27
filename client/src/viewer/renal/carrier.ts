import { Matrix4,Vector3 } from 'three'
import type { BindingSite } from '../../simulation/sites.ts'
import { approach,ease,type Framing } from '../atlas/journey.ts'
import type { RespiratoryPose } from '../heart/motion.ts'
import { angstrom,contact } from '../micro/apical.ts'
import { membraneFrame } from '../micro/transmembrane.ts'
import { orientation,type TissueFrame } from '../micro/window.ts'

const mounts=new WeakMap<TissueFrame,Matrix4>()

export function carrierView(base:Framing,wall:TissueFrame,aspect:number,motion:RespiratoryPose,
  amount:number,focus:number,phase:number,binding?:BindingSite) {
  let world=mounts.get(wall)
  if(!world){
    const {basis}=contact(wall,binding?'glucose':'diuresis')
    world=wall.world.clone().multiply(basis)
    mounts.set(wall,world)
  }
  const local=world.clone().invert()
  const ligand=binding?membraneFrame(binding).ligand:new Vector3(0,9,0)
  const marker=ligand.clone().multiplyScalar(focus)
  const target=motion.point(marker.clone().applyMatrix4(world))
  const span=angstrom*(binding?144*Math.pow(.173,focus):166-51*focus)/Math.min(1,aspect**.75)
  const view=approach(base,target,span,amount)
  const yaw=binding?-.35+.47*phase:-.653+.976*phase
  const pose=orientation({...view,roll:base.roll},world,yaw,.141+.123*focus,amount)
  const region={world,local,focus,weight:ease(amount,.594,.797),marker,
    strength:ease(amount,.046,.29)*(1-ease(amount,.766,.943)),binding}
  return {pose,region}
}

export type CarrierMount=ReturnType<typeof carrierView>['region']
