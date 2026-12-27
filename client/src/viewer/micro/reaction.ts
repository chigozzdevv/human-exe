import { BackSide,SphereGeometry,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import type { Frame } from '#player'
import { ease } from '../atlas/journey.ts'
import { seed,scatter } from '../flow/particles.ts'
import { freeMolecule } from '../flow/receptor.ts'
import { complex } from './site.ts'
import { point,slide } from './slide.ts'

export function demethylationView(){
  const s=slide(0x0b1622,true)
  function form(product:boolean){
    const {geometry,reference,methyl}=freeMolecule(product)
    return {...complex(s,geometry,product?0xb89bff:0xffb429,reference),methyl}
  }
  const before=form(false),after=form(true)
  const shell=s.membrane(0x204253,.19,1,.093)
  shell.side=BackSide
  s.put(new SphereGeometry(13,45,36),shell)
  const solvent=s.group(283,s.membrane(0x286374,.19,.23,.56))
  for(let i=0;i<283;i++){
    const p=point().setFromSphericalCoords(9.1+3.08*scatter(i),Math.acos(2*scatter(i+335)-1),6.28*seed(i))
    if(p.z>1&&Math.hypot(p.x,p.y)<7.63)continue
    solvent.add(p.x,p.y,p.z,.28+.46*seed(i+15))
  }
  const center=point()
  const methyl=before.points[before.methyl]
  const glow=s.membrane(0xffb446,.04,.24,1,{
    color:'color+=vec3(.93,.51,.13);',opacity:'opacity*(.26+.74*rim)',
  })
  const marker=s.put(new SphereGeometry(1,24,15),glow)
  marker.position.copy(methyl)
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,phase:number){
    const d=phase-.611
    const change=ease(phase,.569,.603)*(1-ease(phase,.61,.639))
    before.group.visible=d<0
    after.group.visible=d>=0
    glow.uniforms.opacity.value=change*.54
    marker.visible=change>0
    marker.scale.setScalar(.73+.54*change)
    center.copy(methyl).multiplyScalar(change*.213)
    const aspect=renderer.domElement.clientWidth/renderer.domElement.clientHeight
    const span=(10.9-1.26*change+1200*d*d)/Math.min(1,aspect**.412)
    s.render(renderer,out,frame,center,span,d*4.38,.188-Math.abs(d))
  }
  return {draw,scene:s.scene,camera:s.camera,dispose(){
    s.dispose()
    before.dispose()
    after.dispose()
  }}
}
