import { SphereGeometry, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js'
import type { Frame } from '#player'
import type { Exposure } from '../../simulation/exposure/index.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import { erythrocyte } from '../flow/erythrocyte.ts'
import { fraction,seed,scatter,particles } from '../flow/particles.ts'
import { ease } from '../atlas/journey.ts'
import { slide,point } from './slide.ts'
import { leukocyte } from './leukocyte.ts'

export function plasma(){
  const s=slide(0x371623)
  const r=24.8
  const endothelium=s.membrane(0xa55a55,.37,1,.78)
  const edge=Math.PI*1.12
  const tube=new ParametricGeometry((u,v,p)=>{
    const x=(u-.5)*190,theta=Math.PI*1.5+(v-.5)*edge
    const h=1.02*Math.sin(theta*21+.23*x)+.43*Math.sin(46*theta+.215*x)
    p.set(x,(r+h)*Math.cos(theta),(r+h)*Math.sin(theta))
  },184,82)
  s.put(tube,endothelium)
  const lining=s.group(276,s.membrane(0xca7765,.39),new SphereGeometry(1,15,11))
  const stain=s.group(276,s.membrane(0x883948,.54,1,.58),new SphereGeometry(1,13,9))
  for(let j=-9;j<=9;j++)for(let i=0;i<14;i++) {
    const a=Math.PI*1.5+j*.183+.031*Math.sin(i*.87+j*.15)
    const x=(i-7)*14+6.95*(j%2)
    const y=Math.cos(a),z=Math.sin(a)
    lining.add(x,y*r,z*r,11.3,1.42,2.64,a,.09,.01)
    stain.add(x+2.7*scatter(i+j),y*(r-1.31),z*(r-1.31),3.74,.58,1.37,a,.084,.013)
  }
  const RBC=s.group(252,s.membrane(0xd12b31,.034,1,1.9),erythrocyte(26))
  const platelets=s.group(61,s.membrane(0xe7bc8b,.82,1,1.75),new SphereGeometry(1,16,12))
  const cargo=particles(740)
  s.scene.add(cargo.points)
  const p=point(),center=point()
  let immune:ReturnType<typeof leukocyte>|undefined
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,d:Pick<Exposure,'strength'|'release'|'channel'>,vital:Vitals,stage:string,phase:number) {
    const v=d.strength
    const white=stage==='leukocyte'
    const infusion=stage==='infusion'
    const a=d.channel==='second'?v.second:v.plasma??v.arterial??v.glucose??v.amino??v.lipid
    const b=d.channel==='second'?v.secondary:v.product??v.insulin??v.other
    const clock=vital.seconds
    const position=clock*1.04+.007*Math.sin(6.283*vital.heart.phase)
    const close=ease(phase,0,.39)*(1-ease(phase,.69,1))
    RBC.reset()
    platelets.reset()
    cargo.begin(renderer.domElement.height,renderer.getPixelRatio(),1.45,14.4)
    for(let j=0;j<28;j++){
      const z=-16.24+(j%5)*7.84
      const y=-17.5+Math.floor(j/5)*7.29+1.42*(j%2)
      const dist=Math.hypot(z,y)
      if(dist>18.92)continue
      const speed=.37*(1-(dist/24.6)**2)
      for(let i=0;i<12;i++) {
        const k=j*12+i
        const x=107*(fraction(seed(j+14)+i/12+position*speed)-.5)
        if(white&&Math.hypot(z-15.8,y)<11.7)continue
        const turn=.82*Math.sin(j)+.52*Math.sin(i+position*.67)
        RBC.add(x,y+.69*Math.cos(i+position),z+.68*Math.sin(i+position),.974,.92,.974,
          turn+.61,scatter(k)*3.41,2.49*j+.87*position)
      }
    }
    for(let i=0;i<59;i++) {
      const x=111*(fraction(seed(i+152)+position*.126)-.5)
      const angle=Math.PI*(i*.817+.51)+Math.sin(i)*clock*.1
      const r=19+scatter(i+1173)*2
      if(white&&Math.hypot(r*Math.sin(angle)-15.8,r*Math.cos(angle))<9)continue
      platelets.add(x,r*Math.cos(angle),r*Math.sin(angle),1.21,.43,1.04,x*.061+i,i*.29,x*.13)
    }
    for(let i=0;i<616;i++){
      const r=20.7*Math.sqrt(scatter(i+1834))
      const theta=2.4*i+.13*clock
      const x=119*(fraction(seed(i+195)+position*.33*(1-(r/24)**2))-.5)
      p.set(x,r*Math.sin(theta),r*Math.cos(theta))
      if(white&&Math.hypot(p.x,p.y,p.z-15.8)<7)continue
      const second=i%3===0
      const strength=second?b:a
      if(strength!=null)cargo.add(p,.52+.49*scatter(i+537),Math.sqrt(strength)*.95,Number(second))
    }
    if(infusion&&d.release!=null&&d.release<1)for(let i=0;i<117;i++){
      const t=fraction(seed(i+191)+clock*.52)
      const r=1.4+6.1*t
      p.set(t*33-15,20*Math.exp(-t*3.56)+r*Math.sin(i*3.84),r*Math.cos(i*3.84))
      cargo.add(p,.86,.93*(1-t))
    }
    cargo.end()
    if(white){
      immune??=leukocyte(s)
      immune.cell.position.z=15.8
      immune.adjust(renderer,clock,v.plasma??0,v.cell??0)
    }
    if(immune)immune.cell.visible=white
    const focus=white?20.4:infusion?41:33
    center.set((phase-.5)*27*(white?1-close:1),infusion?9*close:0,white?13.6*close:6.4*close)
    s.render(renderer,out,frame,center,68-(68-focus)*close,.71*(phase-.5),-.113+.197*phase)
  }
  return {scene:s.scene,camera:s.camera,draw,dispose(){immune?.dispose();cargo.dispose();s.dispose()}}
}
