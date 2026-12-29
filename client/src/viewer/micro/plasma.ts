import { Color,SphereGeometry, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import { endothelium } from './endothelium.ts'
import type { Frame } from '#player'
import type { Exposure } from '../../simulation/exposure/index.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import { capacity,plasmaGap,suspension } from './suspension.ts'
import { discPaint,erythrocyte } from '../flow/erythrocyte.ts'
import { attenuation,density,fraction,seed,scatter,suspension as dissolved } from '../flow/particles.ts'
import { ease } from '../atlas/journey.ts'
import { slide,point } from './slide.ts'
import type { Molecular } from '../../simulation/molecular/program.ts'
import { protein,type Scene } from '../../simulation/molecular/library.ts'
import { proteinSpace } from '../molecular/fold.ts'
import { magnification } from '../molecular/scale.ts'
import { crowding } from '../molecular/crowding.ts'
import { leukocyte } from './leukocyte.ts'

const radii=new WeakMap<Scene,number>()

function sampling(lens:Molecular|undefined){
  if(!lens||lens.host!=='plasma'||lens.script.environment!=='plasma'||lens.local||lens.locked)return
  const {script,camera,hostZoom}=lens
  if(!radii.has(script))radii.set(script,proteinSpace(protein(script.structure)).radius)
  const broad=radii.get(script)!*2.56
  const {span}=magnification('plasma',camera,broad,1)
  return {span:span/10000,weight:ease(hostZoom,1,1.92)}
}

export function plasma(){
  const s=slide(0x280d19,true,.669)
  const mist=s.scene.background as Color
  const blood=mist.clone(),solvent=new Color(0x244258)
  const wall=endothelium(s)
  const stream=suspension()
  const proteins=crowding(s,false)
  const target=point()
  const RBC=s.group(capacity,discPaint(s,0xbe1927),erythrocyte(26))
  const fragment=new SphereGeometry(1,22,14)
  const positions=fragment.attributes.position
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i)
    const size=.929+.039*Math.sin(6*x+4*y+7*z)+.028*Math.cos(4*y-5*x+8*z)
    positions.setXYZ(i,x*size,y*size,z*size)
  }
  fragment.computeVertexNormals()
  const platelets=s.group(stream.platelets.length,s.membrane(0xd6a27e,.41,1,1.3,{
    local:true,
    color:`
      float granular=fleck(P*8.54);
      color*=.63+.48*granular+.37*rim;
      color+=vec3(.153,.053,.028)*smoothstep(.58,.73,granular);
    `,
  }),fragment)
  const cargo=dissolved(740)
  s.scene.add(cargo.points)
  const p=point(),center=point()
  let immune:ReturnType<typeof leukocyte>|undefined
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,d:Pick<Exposure,'strength'|'release'>,vital:Vitals,stage:string,phase:number,site?:{parent:number,product:number},roll=0,lens?:Molecular,volume?:{span:number,weight:number}) {
    const sample=volume??(stage==='plasma'&&lens&&lens.hostZoom>1?sampling(lens):undefined)
    const weight=sample?.weight??0
    const v=d.strength
    const white=stage==='leukocyte'
    const infusion=stage==='infusion'
    const parent=site?.parent??0,product=site?.product??0
    const strength=attenuation(parent+product)
    const clock=vital.seconds
    const position=clock*1.04+.007*Math.sin(6.283*vital.heart.phase)
    const close=ease(phase,0,.39)*(1-ease(phase,.69,1))
    wall(close,weight)
    RBC.reset()
    platelets.reset()
    cargo.begin(renderer.domElement.height,renderer.getPixelRatio(),0,14.4)
    const cells=stream.update(position,white)
    for(const c of cells)if(c.radius){
      const scale=c.radius/3.8
      const shear=.022+.065*Math.hypot(c.y,c.z)/20
      const width=1-shear*(.54+.46*Math.sin(c.yaw+c.turn))
      RBC.add(c.x,c.y,c.z,scale*width,.94*scale/width,scale,c.turn,c.yaw,c.roll)
    }
    for(const [i,b] of stream.platelets.entries()){
      if(b.radius)platelets.add(b.x,b.y,b.z,b.radius,.43,1.04,b.x*.061+i,i*.29,b.x*.13)
    }
    for(let i=0;i<616;i++){
      if(!strength||weight>=1)break
      const r=20.7*Math.sqrt(scatter(i+1834))
      const theta=2.4*i+.13*clock
      const x=156*(fraction(seed(i+195)+position*.33*(1-(r/24)**2))-.5)
      p.set(x,r*Math.sin(theta),r*Math.cos(theta))
      const second=scatter(i+97)*(parent+product)<product
      const r0=.52+.49*scatter(i+537)
      const opacity=stream.clearance(p.x,p.y,p.z,r0)
      if(opacity)cargo.add(p,r0,density(strength,i)*opacity*(1-weight),Number(second))
    }
    if(infusion&&d.release!=null&&d.release<1)for(let i=0;i<117;i++){
      const t=fraction(seed(i+191)+clock*.52)
      const r=1.4+6.1*t
      p.set(t*33-15,20*Math.exp(-t*3.56)+r*Math.sin(i*3.84),r*Math.cos(i*3.84))
      const opacity=stream.clearance(p.x,p.y,p.z,.86)
      if(opacity)cargo.add(p,.86,.93*(1-t)*opacity)
    }
    cargo.end()
    if(white){
      immune??=leukocyte(s)
      immune.cell.position.z=stream.leukocyte
      immune.adjust(renderer,clock,parent,v.cell??0)
    }
    if(immune)immune.cell.visible=white
    const focus=white?20.4:infusion?41:31
    center.set((phase-.5)*27*(white?1-close:1),infusion?9*close:0,white?13.6*close:6.4*close)
    let span=68-(68-focus)*close
    if(sample){
      if(white&&immune)center.lerp(target.copy(immune.cytosol).applyQuaternion(immune.cell.quaternion).add(immune.cell.position),ease(weight,0,.57))
      else if(volume)center.lerp(stream.sampleWindow(position,center.x,target),ease(weight,0,.27))
      else center.lerp(plasmaGap(position,center.x,target),ease(weight,0,.27))
      const aspect=renderer.domElement.clientWidth/renderer.domElement.clientHeight
      const width=sample.span/Math.min(1,aspect**.36)
      const zoom=span/(lens?.hostZoom??1)
      span=zoom*(width/zoom)**weight
      if(lens)frame={...frame,pose:{...frame.pose,zoom:frame.pose.zoom/lens.hostZoom}}
    }
    mist.copy(blood).lerp(solvent,weight*(1-ease(span,.85,8)))
    proteins.mesh.position.copy(target)
    proteins.update(clock,white?0:weight*ease(span,.163,.64)*(1-ease(span,3.9,12)))
    s.render(renderer,out,frame,center,span,.71*(phase-.5),-.113+.197*phase,roll)
  }
  return {scene:s.scene,camera:s.camera,draw,dispose(){immune?.dispose();cargo.dispose();s.dispose()}}
}
