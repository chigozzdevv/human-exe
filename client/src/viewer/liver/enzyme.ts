import {Quaternion,Vector3} from 'three'
import {bindingSite} from '../../simulation/sites.ts'
import {complex} from '../micro/site.ts'
import type {Slide} from '../micro/slide.ts'
import type {Hepatocyte} from './reticulum.ts'

const angstrom=.0001
const forward=new Vector3(0,0,1)

export function enzyme(s:Slide,key:string,section:Hepatocyte,origin:Vector3) {
  const site=bindingSite(key)
  if(!site)throw Error('Missing enzyme structure')
  const model=complex(s,site)
  const {group,eye}=model
  const alignment=new Quaternion().setFromUnitVectors(forward,section.axis)
  const inverse=alignment.clone().invert()
  group.visible=false
  group.quaternion.copy(alignment)
  group.scale.setScalar(angstrom)
  // The membrane landmark and the protein were measured independently.
  group.position.copy(origin).add(section.location).addScaledVector(section.axis,.00336)
  function activate(weight:number,yaw:number,pitch:number){
    group.visible=weight>.001
    if(!group.visible)return
    eye.setFromSphericalCoords(1,Math.PI/2-pitch,yaw).applyQuaternion(inverse)
    model.expose.value=weight
  }
  function dispose(){
    group.removeFromParent()
    model.dispose()
    group.traverse(o=>{if('isInstancedMesh' in o&&'dispose' in o&&typeof o.dispose==='function')o.dispose()})
    group.clear()
  }
  return {key,group,activate,dispose,span:model.span*angstrom}
}
