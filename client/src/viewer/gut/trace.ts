import { gastric } from './pour.ts'
import { expansion } from './storage.ts'
import { Vector3 } from 'three'
import type { Transport } from '../../simulation/transport.ts'
import type { Anatomy } from '../atlas/assets.ts'
import { scatter, fraction } from '../flow/particles.ts'

export type Digestive=NonNullable<Anatomy['digestive']>
export type Marker=(p:Vector3,size:number,alpha:number)=>void

export function lumen(tract:Digestive,t:number,u:number,angle:number,radius:number,out:Vector3){
  return tract.sweep?.content(u,angle,radius,t,out)??tract.intestine.getPoint(u,out)
}

export function front(tract:Digestive,s:Transport) {
  return tract.capacity.distance(s.balance?.emptiedMl??0)
}

export function intestinalTrace(tract:Digestive,s:Transport,add:Marker) {
  const b=s.balance
  if(!b||!(b.lumen>0)||!(b.emptiedMl>0))return
  const {capacity,distance}=tract.capacity
  const distention=expansion(b.gastricMl)
  const strength=1-Math.exp(-19*b.lumen/s.dose)
  const p=new Vector3()
  // Each marker advances by the volume displaced since it left the stomach.
  for(let i=0;i<224;i++){
    const offset=capacity*(i+.79*scatter(3*i+12))/224
    if(offset>=b.emptiedMl)break
    const place=(b.emptiedMl-offset)%capacity
    const at=distance(place)
    const turn=6.28*scatter(4*i+7)+.54*s.motion
    lumen(tract,distention,at,turn,.56*Math.sqrt(scatter(7*i+3)),p)
    add(p,.00069+.00075*scatter(2*i+17),strength*(.41+.42*scatter(i+11)))
  }
}

export function digestiveTrace(a:Digestive,s:Transport,add:Marker) {
  const b=s.balance,field=s.field
  if(!b || !field) return
  const total=b.esophagus+b.stomach+b.lumen+b.wall
  if(total<.00001*s.dose) return
  const {distention,wet,volume,head,tail,inlet}=gastric(a,b,field)
  const {inner,outer,station}=a.villus
  const center=lumen(a,distention,(station-36)/240,0,0,new Vector3())
  const reach=front(a,s)
  const p=new Vector3(),n=new Vector3(),lateral=new Vector3(),axis=new Vector3()
  const strength=(1-Math.exp(-60*total/s.dose))*.68
  const age=Math.log1p(s.seconds)
  const count=125
  const column=Math.min(b.stomach,s.dose*volume/field.serving.drinkMl)
  const theta=2*Math.PI
  for(let i=0;i<count;i++) {
    const k=scatter(i*3),phi=theta*scatter(i*3+1)
    let x=total*(i+.5)/count
    if(x<b.esophagus) {
      let pending=x*field.serving.drinkMl/s.dose
      let fill=0
      for(const {head,tail,volume} of field.boluses) {
        if(pending<=volume) {
          const z=.084+.832*pending/volume
          const shape=Math.min(1,Math.sqrt(8*z*(1-z)))
          const radius=Math.sqrt(volume*1e-6/(Math.PI*a.swallow.getLength()*(head-tail)))
          fill=radius*.635*Math.sqrt(k)*shape
          const u=tail+(head-tail)*z
          a.swallow.getPointAt(u,p)
          a.swallow.getTangentAt(u,axis)
          lateral.set(1,0,0).addScaledVector(axis,-axis.x).normalize()
          n.crossVectors(axis,lateral)
          break
        }
        pending-=volume
      }
      p.addScaledVector(lateral,fill*Math.cos(phi)).addScaledVector(n,fill*.82*Math.sin(phi))
    } else if((x-=b.esophagus)<b.stomach && wet.length) {
      if(x<column) {
        inlet.getPoint(tail+(head-tail)*x/column,p)
        p.x+=.002*Math.cos(phi)
        p.z+=.002*Math.sin(phi)
        add(p,.0023,strength)
        continue
      }
      const spin=phi+age*1.35+Math.sin(phi+age)*.4
      const r=.465*Math.sqrt(scatter(i*3+2))
      const height=.5+.78*(k-.5)+.073*Math.sin(2*age+phi)
      if(!a.storage.sample(height,.5+Math.cos(spin)*r,.5+Math.sin(spin)*r,p))continue
    } else if((x-=b.stomach)<b.lumen || !wet.length) {
      lumen(a,distention,reach*fraction(k+age*.085),phi,.51*Math.sqrt(scatter(i*3+2)),p)
    } else if(reach>=(station-36)/240) {
      const t=fraction(k+age*.7)
      if(t<.4) p.lerpVectors(center,inner,t/.4)
      else p.lerpVectors(inner,outer,(t-.4)/.6)
    } else {
      const u=(x-b.lumen)/Math.max(b.wall,1e-9)
      lumen(a,distention,reach*u,phi,.65,p)
    }
    add(p,.0024+.0021*k,strength*(.43+.45*k))
  }
}
