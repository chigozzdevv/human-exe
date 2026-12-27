import { Vector3 } from 'three'
import { ease } from '../../src/viewer/atlas/journey.ts'
import type { Body } from '#player'

export function corridor(p:Vector3,body:Body,key:string) {
  const f=body==='female'
  const y=p.y-(f?1160:1230)
  const w=ease(y,-55,-15)*(1-ease(y,8,47))*(1-ease(-p.x,29,62))
  const level=1-ease(Math.abs(y-2),9,42)
  if(key==='aorta'){
    p.x+=w*(f?2.1:1.6)+level*(f?6.4:3.5)
    p.z-=f?3.3*level:1.7*w+.24*level
  } else if(key==='liver') {
    const reach=(1-ease(y,1,32))*ease(y,-58,-29)*ease(p.x,-49,-5)*(1-ease(p.x,15,56))
    p.z+=(f?22:17)*reach*(1-ease(p.z,13,f?70:95))
  } else {
    const field=w*(1-ease(p.x,-3,19))*(1-ease(Math.abs(p.z-12),20,54))
    const push=key==='vena_cava_inferior'?w:field
    const away=key==='vena_cava_inferior'?level:level*(1-ease(p.x,-3,19))*(1-ease(Math.abs(p.z-12),20,54))
    p.x-=push*(f?12.6:10.9)+away*(f?1.6:3.35)
    p.z+=push*(f?2.75:5.1)-away*(f?3.3:.24)
  }
  return p
}

export function alignVessel(body:Body,key:string,scale:number[]|undefined,translation:number[]|undefined,points:Float64Array) {
  const s=scale?.map(v=>v*1000/32767)??[1000,1000,1000]
  const b=translation?.map(v=>v*1000)??[0,0,0]
  const p=new Vector3()
  for(let i=0;i<points.length;i+=3) {
    p.set(points[i]*s[0]+b[0],points[i+1]*s[1]+b[1],points[i+2]*s[2]+b[2])
    corridor(p,body,key)
    points[i]=(p.x-b[0])/s[0]
    points[i+1]=(p.y-b[1])/s[1]
    points[i+2]=(p.z-b[2])/s[2]
  }
}
