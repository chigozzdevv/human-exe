import { DodecahedronGeometry, SphereGeometry,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import type { Frame } from '#player'
import type { Exposure } from '../../simulation/exposure/index.ts'
import { scatter,seed,fraction,particles } from '../flow/particles.ts'
import { ease } from '../atlas/journey.ts'
import { point,slide } from './slide.ts'
import { erythrocyte } from '../flow/erythrocyte.ts'

export function adipose(){
  const s=slide(0x331b1e)
  const fat=s.group(218,s.membrane(0xffc864,.33,.62,.038),new DodecahedronGeometry(1,4))
  const oil=s.group(218,s.membrane(0xe29741,.12,1,.016))
  const cores=s.group(218,s.membrane(0x964974,.37,.94,.23))
  const fibre=s.membrane(0xe8ac80,.58,.36,.058)
  let i=0
  for(let z=0;z<3;z++)for(let j=-3;j<=3;j++)for(let k=-4;k<=4;k++){
    const r=32+6*scatter(i+63)
    const h=31+7*seed(i)
    const x=70*k+31*(j%2)+15*scatter(i+181),y=64*j+6*Math.sin(1.7*k)
    const d=-66*z+6*scatter(i++)
    fat.add(x,y,d,r,h,38,.08,.03,.16)
    oil.add(x,y+1,d-2,r*.914,h*.92,32)
    cores.add(x+4,y-.69*h,d+24,7,3.63,2.8,-.48,-.24,Math.cos(i)*.54)
  }
  for(let j=-5;j<=5;j++) {
    const line=Array.from({length:38},(_,i)=>point((i-19)*18,32*j+13*Math.sin(.42*i+j),27+5*Math.sin(i*.74)))
    s.line(line,1.33,fibre,93,6)
  }
  const endo=s.membrane(0xc4473f,.28,.6,.185)
  const blood=s.group(144,s.membrane(0x92162c,.06,.99,1.23),erythrocyte(16))
  const paths=[0,1,2].map(i=>{
    const coords=Array.from({length:25},(_,j)=>point(19*(j-12),(i-1)*82+17*Math.sin(j*.74+.95*i),44+11*Math.sin(j*.86+i)))
    return s.line(coords,5.27,endo,142,12).path
  })
  const solute=particles(370)
  const p=point()
  s.scene.add(solute.points)
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,data:Exposure,phase:number,clock:number){
    const {plasma,fat}=data.strength
    const trace=data.spec.process==='immune'
    const zoom=ease(phase,0,.31)*(1-ease(phase,.73,1))
    blood.reset()
    solute.begin(renderer.domElement.height,renderer.getPixelRatio(),1.55,14.4)
    for(const [j,path] of paths.entries())for(let k=0;k<47;k++){
      const t=fraction((k+scatter(j))/47+clock*.18)
      path.getPointAt(t,p)
      blood.add(p.x,p.y,p.z,.96,.92,.93,clock*.36+k,j,Math.sin(k))
      if(trace) {
        p.z+=3.3
        solute.add(p,2.01,(plasma??0)*.97)
        const u=fraction(clock*.41+seed(k))
        p.y+=8+11*u
        p.z+=3*Math.sin(u*14+k)
        solute.add(p,2.67,(fat??0)*.91*Math.sin(u*Math.PI),1)
      }
    }
    solute.end()
    s.render(renderer,out,frame,p.set((phase-.5)*126,-6+18*zoom,39),331-199*zoom,.27-.6*phase,-.15)
  }
  return {draw,dispose(){solute.dispose();s.dispose()}}
}
