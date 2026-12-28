import { Group,Quaternion,Vector3 } from 'three'
import { compound,type Compound } from '../../simulation/molecular/library.ts'
import type { Slide } from '../micro/slide.ts'
import { atoms,coordinates } from './atoms.ts'

const axes=[[.96,.15,.23],[.12,.87,-.46],[-.27,.46,.88]]
export function shell(solute:Compound){
  const structure=compound('water')
  const charge=solute.charges?.[0]?.[1]
  if(!charge||!solute.hydration||solute.atoms.length!==1)throw Error('Unknown ion geometry')
  const {distance}=solute.hydration
  const [o,h,k]=coordinates(structure)
  const axis=charge<0?h.clone().sub(o):h.clone().add(k).multiplyScalar(.5).sub(o)
  const waters=axes.flatMap(v=>[1,-1].map(sign=>new Vector3(...v).normalize().multiplyScalar(sign)))
  const poses=waters.map(p=>new Quaternion().setFromUnitVectors(axis.clone().normalize(),p.clone().multiplyScalar(Math.sign(charge))))
  function at(i:number,t:number){
    const radial=waters[i]
    const roll=new Quaternion().setFromAxisAngle(radial,i*1.722+.29*Math.sin(2.3*t+i))
    const center=radial.clone().multiplyScalar(distance+.038*Math.sin(t*2.11+i))
    return {center,turn:roll.multiply(poses[i])}
  }
  return {structure,waters,at}
}

export function hydrate(s:Slide,solute:Compound,parent:Group){
  const {structure,waters,at}=shell(solute)
  const points=coordinates(structure)
  const centered=points.map(p=>p.clone().sub(points[0]))
  const roots=waters.map(()=>{
    const {root,material}=atoms(s,structure,centered,0x74b4cc,0,centered.length,{
      color:'color=mix(color,vec3(.052,.124,.193),.38);',
    })
    parent.add(root)
    material.uniforms.ripple.value=.04
    return root
  })
  return (time:number)=>{
    for(const [i,root] of roots.entries()){
      const {center,turn}=at(i,time)
      root.position.copy(center)
      root.quaternion.copy(turn)
    }
  }
}
