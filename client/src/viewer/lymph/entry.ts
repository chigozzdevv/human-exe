import { CatmullRomCurve3, Curve, Vector3, type Matrix4 } from 'three'
import { taper } from '../flow/taper.ts'
import type { Body } from '#player'
import settings from '../../../../data/parameters/lymph.json' with {type:'json'}

export const feederRadius=(t:number)=>13e-6+.00054*t**.765

export function entry(body:Body,core:CatmullRomCurve3,world:Matrix4){
  const cfg=settings[body]
  const site=(x:number,y:number,z:number)=>new Vector3(x,y,z).applyMatrix4(world)
  const origin=core.getPoint(0).applyMatrix4(world)
  const inlet=new Vector3().fromArray(cfg.entry).multiplyScalar(.001)
  const bend=site(-28,-1171,-65)
  const under=site(-324,-1380,-651)
  const pass=site(-465,-1655,-1532)
  const first=origin.clone().lerp(inlet,.39)
  first.x-=.004
  const last=inlet.clone().addScaledVector(new Vector3().fromArray(cfg.approach),.001)
  const path=new CatmullRomCurve3([origin,bend,under,pass,first,last,inlet])
  path.arcLengthDivisions=438
  return path
}

type Drain={lacteal:CatmullRomCurve3,collector:CatmullRomCurve3,local:Matrix4}

export function collection({lacteal,collector,local}:Drain){
  const end=lacteal.getPoint(1)
  const axis=lacteal.getTangent(1)
  const length=lacteal.getLength()
  const tip=(t:number)=>Math.max(0,Math.min(1,(t*2)**1.36))
  const reach=(t:number)=>Math.max(0,2*t-1)**2
  const d=(t:number)=>tip(t)*(length+13)-13
  class Drainage extends Curve<Vector3> {
    constructor(){super()}
    getPoint(t:number,p=new Vector3()){
      if(t>.5)return collector.getPointAt(reach(t),p).applyMatrix4(local)
      const offset=d(t)
      return offset<0?p.copy(end).addScaledVector(axis,-offset):lacteal.getPointAt(1-offset/length,p)
    }
    override getPointAt(t:number,p?:Vector3){return this.getPoint(t,p)}
    override getTangentAt(t:number,p?:Vector3){return this.getTangent(t,p)}
  }
  function size(t:number) {
    if(t>.5)return feederRadius(reach(t))*1e6
    return Math.sqrt(Math.max(.36,169-Math.min(0,d(t))**2))
  }
  return taper(new Drainage(),size,224,20,1,true)
}
