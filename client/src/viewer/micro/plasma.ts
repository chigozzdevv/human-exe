import { SphereGeometry, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js'
import type { Frame } from '#player'
import type { Exposure } from '../../simulation/exposure/index.ts'
import { local,type Concentrations } from '../../simulation/regional.ts'
import { edgeIndex } from '../../simulation/transport.ts'
import { plasmaStation } from '../../player/transit.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import { capacity,plasmaGap,suspension } from './suspension.ts'
import { erythrocyte } from '../flow/erythrocyte.ts'
import { attenuation,density,fraction,seed,scatter,suspension as dissolved } from '../flow/particles.ts'
import { ease } from '../atlas/journey.ts'
import { slide,point } from './slide.ts'
import type { Molecular } from '../../simulation/molecular/program.ts'
import { protein,type Scene } from '../../simulation/molecular/library.ts'
import { proteinSpace } from '../molecular/fold.ts'
import { magnification } from '../molecular/scale.ts'
import { leukocyte } from './leukocyte.ts'

const branch=edgeIndex('lPalm','lConfluence')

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
  const stream=suspension()
  const target={value:point()},opening={value:0}
  const RBC=s.group(capacity,s.membrane(0xc5182c,.085,1,1.73,{
    local:true,
    common:'uniform vec3 target; uniform float opening; varying vec3 relative;',
    vertex:'relative=(modelViewMatrix*vec4(p.xyz-target,0.)).xyz;',
    fragment:`
      float r=length(relative.xy);
      float cut=smoothstep(.26,1.,opening)*smoothstep(.0,2.,relative.z);
      if(relative.z>.0&&r<cut*(5.+.49*relative.z))discard;
    `,
    color:`
      float face=abs(dot(n,normalize(vec3(.3,.26,.75))));
      color*=vec3(1.,.73,.69)*(.64+.32*face);
      color+=vec3(.137,.014,.025)*rim+vec3(.267,.102,.077)*gleam;
    `,
  }),erythrocyte(26))
  Object.assign(RBC.mesh.material.uniforms,{target,opening})
  const platelets=s.group(stream.platelets.length,s.membrane(0xe7bc8b,.82,1,1.75),new SphereGeometry(1,16,12))
  const cargo=dissolved(740)
  s.scene.add(cargo.points)
  const p=point(),center=point()
  let immune:ReturnType<typeof leukocyte>|undefined
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,d:Pick<Exposure,'strength'|'release'>,vital:Vitals,stage:string,phase:number,field?:Concentrations,roll=0,lens?:Molecular) {
    const sample=stage==='plasma'?sampling(lens):undefined
    const weight=sample?.weight??0
    opening.value=weight
    const v=d.strength
    const white=stage==='leukocyte'
    const infusion=stage==='infusion'
    const site=field&&local(field,branch,plasmaStation)
    const parent=site?.parent??0,product=site?.product??0
    const strength=attenuation(parent+product)
    const clock=vital.seconds
    const position=clock*1.04+.007*Math.sin(6.283*vital.heart.phase)
    const close=ease(phase,0,.39)*(1-ease(phase,.69,1))
    RBC.reset()
    platelets.reset()
    cargo.begin(renderer.domElement.height,renderer.getPixelRatio(),0,14.4)
    const cells=stream.update(position,white)
    for(const c of cells)if(c.radius){
      const scale=c.radius/3.8
      RBC.add(c.x,c.y,c.z,scale,.94*scale,scale,c.turn,c.yaw,c.roll)
    }
    for(const [i,b] of stream.platelets.entries()){
      if(b.radius)platelets.add(b.x,b.y,b.z,b.radius,.43,1.04,b.x*.061+i,i*.29,b.x*.13)
    }
    for(let i=0;i<616;i++){
      const r=20.7*Math.sqrt(scatter(i+1834))
      const theta=2.4*i+.13*clock
      const x=156*(fraction(seed(i+195)+position*.33*(1-(r/24)**2))-.5)
      p.set(x,r*Math.sin(theta),r*Math.cos(theta))
      const second=scatter(i+97)*(parent+product)<product
      if(!strength||weight>=1)continue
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
    if(sample&&lens){
      plasmaGap(position,center.x,target.value)
      center.lerp(target.value,weight)
      const aspect=renderer.domElement.clientWidth/renderer.domElement.clientHeight
      const width=sample.span/Math.min(1,aspect**.36)
      const zoom=span/lens.hostZoom
      span=zoom*(width/zoom)**weight
      frame={...frame,pose:{...frame.pose,zoom:frame.pose.zoom/lens.hostZoom}}
    }
    s.render(renderer,out,frame,center,span,.71*(phase-.5),-.113+.197*phase,roll)
  }
  return {scene:s.scene,camera:s.camera,draw,dispose(){immune?.dispose();cargo.dispose();s.dispose()}}
}
