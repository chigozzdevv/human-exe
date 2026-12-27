import { Vector3 } from 'three'
import type { Vitals } from '../../simulation/vitals.ts'
import { chestPoint } from '../heart/motion.ts'

export function expansion(state:Vitals){
  return Math.cbrt((state.work?.air??2300+350*state.lung.breath)/2300)
}

const center=new Vector3(),relative=new Vector3()
export function airPoint(p:Vector3,site:Vector3,heart:Vector3,breath:number,scale:number,out:Vector3){
  const d=relative.subVectors(p,site).length()
  if(d>=.00346)return chestPoint(p,heart,breath,out)
  chestPoint(site,heart,breath,center).addScaledVector(relative,scale)
  if(d<=.00148)return out.copy(center)
  const u=(d-.00148)/.00198
  return chestPoint(p,heart,breath,out).lerp(center,1-u*u*(3-2*u))
}

export const acinarMotion=`
  vec3 deformAirspace(vec3 p,vec3 site,vec3 origin,float breath,float scale){
    vec3 delta=p-site;
    vec3 local=thorax(site,origin,breath)+scale*delta;
    return mix(local,thorax(p,origin,breath),smoothstep(.00148,.00346,length(delta)));
  }`
