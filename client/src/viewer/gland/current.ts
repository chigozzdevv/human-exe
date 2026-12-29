import { SphereGeometry,Vector3,type WebGLRenderer } from 'three'
import { ease } from '../atlas/journey.ts'
import { discPaint,erythrocyte } from '../flow/erythrocyte.ts'
import { attenuation,density,fraction,suspension,scatter,seed } from '../flow/particles.ts'
import type { Slide } from '../micro/slide.ts'
import type { Supply } from './join.ts'
import { transit } from './transit.ts'
import type { Bed } from './vessels.ts'

export function current(s:Slide,bed:Bed,connector:Supply){
  const paths=transit(bed,connector)
  const parcels=paths.flatMap((path,i)=>{
    const count=Math.ceil(87*path.share*path.duration)
    return Array.from({length:count},(_,k)=>({path,start:(k+.58*scatter(k+71*i)+.4*seed(i))/count}))
  })
  const red=discPaint(s,0xb71027)
  const cells=s.group(parcels.length,red,erythrocyte(18))
  const distant=s.group(parcels.length,red,new SphereGeometry(1,8,5))
  const solute=suspension(parcels.length)
  const p=new Vector3()
  s.scene.add(solute.points)
  function draw(renderer:WebGLRenderer,clock:number,span:number,level:number,bend:(v:Vector3)=>Vector3){
    const wide=ease(span,280,1060)
    const group=wide>.64?distant:cells
    cells.reset()
    distant.reset()
    const signal=attenuation(level)
    solute.begin(renderer.domElement.height,renderer.getPixelRatio(),0,18)
    for(let i=0;i<parcels.length;i++){
      const {path,start}=parcels[i]
      const t=fraction(start+clock/path.duration)*path.duration
      const theta=6.28*seed(i)+clock*.17
      const r=path.locate(t,p,theta,Math.sqrt(seed(i*17+58)),3.91)
      bend(p)
      const scale=group===cells?1:3.61
      group.add(p.x,p.y,p.z,.964*scale,(group===cells?.9:.486)*scale,.962*scale,
        .51*Math.sin(i*.75+clock),theta,.57*Math.cos(clock-i*.49))
      if(signal>0&&i%3===0){
        const time=fraction(start+clock/path.duration+.00084)*path.duration
        path.locate(time,p,theta+2.73,seed(i*41+6),.93)
        bend(p)
        const distal=ease(r,8,16)
        const visible=1-.626*wide*(1-distal)
        solute.add(p,2.64+3.24*distal,density(signal,i)*visible*(.72+.34*seed(i*31)))
      }
    }
    solute.end()
  }
  return {draw,dispose:solute.dispose}
}
