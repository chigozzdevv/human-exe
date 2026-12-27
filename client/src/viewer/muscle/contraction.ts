import { Vector3, Vector4 } from 'three'
import { splitLimb } from '../../simulation/limb.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import { ease } from '../atlas/journey.ts'
import type { Supply } from './connection.ts'

export function contract(p:Vector3,unit:{site:Vector3},state:{length:number},direction:Vector3) {
  const d=p.distanceToSquared(unit.site)
  if(d>=.029**2||state.length===1)return p
  const s=state.length+(1-state.length)*ease(Math.sqrt(d),.008,.029)
  p.sub(unit.site)
  const along=p.dot(direction)
  const r=1/Math.sqrt(s)
  return p.multiplyScalar(r).addScaledVector(direction,along*(s-r)).add(unit.site)
}

export function strain() {
  const legs=Array.from({length:2},()=>({site:new Vector3(),axis:new Vector3(),length:1,vector:new Vector4()}))
  const uniforms={origins:{value:legs.map(l=>l.site)},deformation:{value:legs.map(l=>l.vector)}}
  function update(units:Supply[],vital:Vitals,load?:number|null){
    for(const leg of legs){leg.length=1;leg.vector.w=1}
    if(!vital.stride&&!load)return
    for(const unit of units){
      if(unit.arm)continue
      const leg=legs[unit.side==='l'?0:1]
      leg.length=splitLimb(unit,vital,load).length
      leg.site.copy(unit.site)
      leg.axis.copy(unit.axis)
      leg.vector.set(unit.axis.x,unit.axis.y,unit.axis.z,leg.length)
    }
  }
  function move(p:Vector3){
    const leg=legs[p.x>0?0:1]
    return contract(p,leg,leg,leg.axis)
  }
  return {uniforms,update,move}
}

export const contraction=`
  vec3 shorten(vec3 p,vec3 site,vec3 axis,float ratio) {
    vec3 offset=p-site;
    float d=dot(offset,offset);
    if(d>=.029*.029||ratio==1.)return p;
    float s=mix(ratio,1.,smoothstep(.008,.029,sqrt(d)));
    vec3 axial=axis*dot(axis,offset);
    return site+axial*s+(offset-axial)*inversesqrt(s);
  }`
