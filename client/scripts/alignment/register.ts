import type { Vector3 } from 'three'
import model from '../../../data/parameters/lung.json' with {type:'json'}
import { ease } from '../../src/viewer/atlas/journey.ts'

function ramp(x:number,lo:number,hi:number) {
  return Math.min(1,Math.max(0,(x-lo)/(hi-lo)))
}

export function anteriorBranch(p:Vector3){
  const front=ease(p.x,.024,.06)*ease(p.z,-.012,.019)
  const weight=front*ease(p.y,1.188,1.211)*(1-ease(p.y,1.238,1.271))
  const lateral=ease(p.x,.07,.095)
  p.x-=(.002+.003*lateral)*weight
  p.y-=.0015*weight
  p.z-=(.010+.002*lateral)*weight
  return p
}

export function withinRibs(p:Vector3,female:boolean,airway:boolean) {
  const x=Math.abs(p.x),y=p.y,z=p.z
  const w=airway?ease(x,.009,.027):1
  if(female){
    const t=ramp(y+.44*z,1.17,1.299)
    p.y-=w*t*(.022+.018*ramp(x,.05,.091))
    p.z-=w*t*(.008+.005*ramp(x,.035,.086))
    p.x*=1-w*.118*ramp(y,1.15,1.28)
    p.z+=w*(1-t)*(.009*ramp(z,-.02,.025)-.005*ramp(-z,.026,.059))
  } else p.y-=w*ramp(y+.32*z,1.31,1.414)*.008
  if(airway&&w>0){
    const u=p.x*1000,v=p.y*1000,s=p.z*1000
    for(const [a,b,c,r,dx,dy,dz] of model[female?'female':'male'].bronchial){
      const offset=.001*w*Math.exp(-((u-a)**2+(v-b)**2+(s-c)**2)/(r*r))
      p.x+=dx*offset
      p.y+=dy*offset
      p.z+=dz*offset
    }
    if(female)anteriorBranch(p)
  }
  return p
}
