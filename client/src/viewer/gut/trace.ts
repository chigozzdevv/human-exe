import { gastric } from './pour.ts'
import { depth,type Column } from './liquid.ts'
import { expansion } from './storage.ts'
import { Vector3 } from 'three'
import type { Transport } from '../../simulation/transport.ts'
import type { Anatomy } from '../atlas/assets.ts'
import { scatter, fraction } from '../flow/particles.ts'

export type Digestive=NonNullable<Anatomy['digestive']>
export type Marker=(p:Vector3,size:number,alpha:number,region?:number)=>void

export function lumen(tract:Digestive,t:number,u:number,angle:number,radius:number,out:Vector3,column?:Column){
  return tract.sweep?.content(u,angle,radius,t,out,column)??tract.intestine.getPoint(u,out)
}

// The advancing liquid is assumed to fill half the lumen.
export function sweptVolume(passed:number) {
  return 2*passed
}

export function front(tract:Digestive,s:Transport) {
  const b=s.balance
  return b?tract.capacity.distance(sweptVolume(b.emptiedMl),expansion(b.gastricMl)):0
}

export function liquidColumn(a:Digestive,fill:number,passed:number,remaining:number,time:number):Column {
  const swept=sweptVolume(passed)
  const reach=a.capacity.distance(swept,fill)
  const occupied=Math.min(swept,a.capacity.volume(fill))
  const level=depth(remaining/Math.max(.005,occupied))
  return {level,reach,time}
}

export function displaced(tract:Digestive,fill:number,emptied:number,emit:(id:number,u:number)=>void) {
  if(!(emptied>0))return
  const {volume,distance,capacity}=tract.capacity
  const limit=224
  const space=volume(fill),step=capacity/(limit-1)
  const first=Math.max(0,Math.floor((emptied-space)/step))
  const end=Math.min(first+limit,Math.ceil(emptied/step))
  // A parcel keeps its inlet volume and leaves the trace when it passes the last section.
  for(let id=first;id<end;id++){
    const offset=step*(id+.1+.79*scatter(3*id+12))
    const place=emptied-offset
    if(place>=0&&place<space)emit(id,distance(place,fill))
  }
}

export function intestinalTrace(tract:Digestive,s:Transport,add:Marker) {
  const b=s.balance
  if(!b||!(b.lumen>0)||!(b.emptiedMl>0))return
  const distention=expansion(b.gastricMl)
  const strength=1-Math.exp(-19*b.lumen/s.dose)
  const liquid=liquidColumn(tract,distention,b.emptiedMl,b.lumenMl,s.motion)
  const p=new Vector3()
  displaced(tract,distention,sweptVolume(b.emptiedMl),(i,at)=>{
    const turn=6.28*scatter(4*i+7)+.54*s.motion
    lumen(tract,distention,at,turn,.56*Math.sqrt(scatter(7*i+3)),p,liquid)
    add(p,.00069+.00075*scatter(2*i+17),strength*(.41+.42*scatter(i+11)),2)
  })
}

export function digestiveTrace(a:Digestive,s:Transport,add:Marker) {
  const b=s.balance,field=s.field
  if(!b || !field) return
  const total=b.esophagus+b.stomach+b.lumen+b.wall
  if(total<.00001*s.dose) return
  const {distention,wet,volume,head,tail,inlet}=gastric(a,b,field)
  const {inner,outer,station}=a.villus
  const center=lumen(a,distention,(station-36)/240,0,0,new Vector3())
  const wetted=Math.min(sweptVolume(b.emptiedMl),a.capacity.volume(distention))
  const where=(fraction:number)=>a.capacity.distance(wetted*fraction,distention)
  const liquid=liquidColumn(a,distention,b.emptiedMl,b.lumenMl,s.motion)
  const reach=liquid.reach
  const p=new Vector3(),n=new Vector3(),lateral=new Vector3(),axis=new Vector3()
  const strength=(1-Math.exp(-60*total/s.dose))*.68
  const age=Math.log1p(s.seconds)
  const count=125
  const column=Math.min(b.stomach,s.dose*volume/field.serving.drinkMl)
  const theta=2*Math.PI
  for(let i=0;i<count;i++) {
    const k=scatter(i*3),phi=theta*scatter(i*3+1)
    let x=total*(i+.5)/count
    let region=2
    if(x<b.esophagus) {
      region=0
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
      region=1
      if(x<column) {
        inlet.getPoint(tail+(head-tail)*x/column,p)
        p.x+=.002*Math.cos(phi)
        p.z+=.002*Math.sin(phi)
        add(p,.0023,strength,region)
        continue
      }
      const spin=phi+age*1.35+Math.sin(phi+age)*.4
      const r=.465*Math.sqrt(scatter(i*3+2))
      const height=.5+.78*(k-.5)+.073*Math.sin(2*age+phi)
      if(!a.storage.sample(height,.5+Math.cos(spin)*r,.5+Math.sin(spin)*r,p))continue
    } else if((x-=b.stomach)<b.lumen || !wet.length) {
      const u=where(1-Math.max(0,Math.min(1,x/Math.max(1e-9,b.lumen))))
      lumen(a,distention,u,phi+.61*age,.51*Math.sqrt(scatter(i*3+2)),p,liquid)
    } else if(reach>=(station-36)/240) {
      region=3
      const t=fraction(k+age*.7)
      if(t<.4) p.lerpVectors(center,inner,t/.4)
      else p.lerpVectors(inner,outer,(t-.4)/.6)
    } else {
      const u=(x-b.lumen)/Math.max(b.wall,1e-9)
      lumen(a,distention,where(u),phi,.65,p)
    }
    add(p,.0024+.0021*k,strength*(.43+.45*k),region)
  }
}
