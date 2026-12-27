import {
  FrontSide,Mesh,SphereGeometry,
  type Group,type OrthographicCamera,type WebGLRenderer,type WebGLRenderTarget,
} from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import type {Frame} from '#player'
import {ease} from '../atlas/journey.ts'
import {slide} from '../micro/slide.ts'
import type {RespiratoryPose} from '../heart/motion.ts'
import {type Site,unit} from './site.ts'
import {objective} from './lens.ts'
import {localCamera} from '../micro/registration.ts'
import {scatter} from '../flow/particles.ts'
import {extendVessel} from './outlet.ts'
import {filtrationSites} from './sites.ts'
import {nephron,type TuftRoutes} from './paths.ts'
import {passage,type RenalFlow} from './passage.ts'
import {tubule} from './tubule.ts'

export {renalWindow} from './lens.ts'
export type {RenalFlow} from './passage.ts'

export async function glomerulus(buffer:ArrayBuffer) {
  const {scene:root}=await new GLTFLoader().parseAsync(buffer,'')
  const s=slide(0x280e1b,true,.357)
  const vessels:{incoming:boolean,course:ReturnType<typeof extendVessel>,mesh:Mesh}[]=[]
  const cells:Mesh[]=[]
  const tuft=root.getObjectByName('capillaries')
  if(!(tuft instanceof Mesh))throw Error('Missing glomerular tuft')
  let podocytes=0
  const pulse={value:0}
  root.traverse(m=>{
    if(!(m instanceof Mesh))return
    for(const material of [m.material].flat())material.dispose()
    const g=m.geometry
    g.scale(1000,1000,1000)
    const afferent=m.name.startsWith('afferent')
    const course=m.name.endsWith('_arteriole')?extendVessel(g,afferent):undefined
    g.computeVertexNormals()
    const cell=m.name.startsWith('podocyte')
    if(cell)podocytes++
    const tone=[0xcf9672,0xc49272,0xd2956c,0xd4a57e]
    const surface=cell?s.membrane(tone[podocytes%4],.4,1,1.16):
      s.membrane(m===tuft?0xb32c35:afferent?0xd3443d:0xa23145,.18,m===tuft?.735:.45,.9,{
        common:'uniform float pulse;',
        color:'color+=vec3(.052,.005,.008)*(.81+pulse*.26);',
        opacity:'opacity*(.82+.37*rim)',
      })
    surface.uniforms.pulse=pulse
    surface.side=FrontSide
    const part=s.put(g,surface)
    part.renderOrder=cell?0:2
    part.applyMatrix4(m.matrixWorld)
    if(course)vessels.push({incoming:afferent,course,mesh:part})
    else cells.push(part)
  })
  if(podocytes!==15||vessels.length!==2)throw Error('Incomplete glomerular reference')
  const sites=filtrationSites(tuft.geometry)
  const aff=vessels.find(v=>v.incoming)!.course.lumen
  const eff=vessels.find(v=>!v.incoming)!.course.lumen
  const model=nephron(root.userData as TuftRoutes,aff,eff)
  const layer=tubule(s,model,vessels.find(v=>!v.incoming)!.mesh.geometry)
  const blood=passage(s,model)
  const background=s.group(222,s.membrane(0x5f1f38,.43,1,.75,{
    vertex:`
      p.xyz+=vec3(2.31*sin(.334*p.z+p.x*.27),1.84*cos(.17*p.x-.3*p.z),2.07*sin(.23*p.x+.37*p.y));
    `,color:'color*=.412;',
  }),new SphereGeometry(1,16,13))
  for(let i=0;i<222;i++){
    const r=32+47*scatter(i*3)
    const y=i<132?r*Math.cos(i*2.4):-55-51*scatter(i)
    background.add(r*Math.sin(i*2.4),y,-39-21*scatter(i+72),16,18,10,.1,.2,i*.63)
  }
  function update(renderer:WebGLRenderer,flow:RenalFlow,clock:number,near:number,site?:Site) {
    pulse.value=Math.sin(clock*7.54)
    layer.detail(near)
    blood.draw(renderer,flow,clock,site)
  }
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,flow:RenalFlow,phase:number,clock:number) {
    const aspect=renderer.domElement.clientWidth/renderer.domElement.clientHeight
    const lens=objective(frame.inspecting&&frame.view==='glomerulus'?.294:phase,aspect)
    update(renderer,flow,clock,lens.zoom)
    s.render(renderer,out,frame,lens.center,lens.span,lens.yaw,lens.pitch)
  }
  const sleeves={
    inlet:s.membrane(0xd3443d,.18,.45,.9),
    outlet:s.membrane(0xa23145,.18,.45,.9),
    tubule:s.membrane(0xe69a6b,.26,.57,1.2),
  }
  for(const m of Object.values(sleeves))m.side=FrontSide
  const device=localCamera(unit)
  function mounted(renderer:WebGLRenderer,out:WebGLRenderTarget|null,parent:OrthographicCamera,pose:RespiratoryPose,
    site:Site,flow:RenalFlow,clock:number,context:Group,complete:boolean) {
    const {camera,span,distance}=device.align(parent,site,pose)
    s.range.value=span
    update(renderer,flow,clock,1-ease(span,21,64),site)
    const backdrop=s.scene.background
    const clear=renderer.autoClear
    try{
      if(complete){
        s.scene.add(context)
        s.mounted(renderer,out,camera,distance-span*.38,span)
      }else{
        s.near.value=distance-span*.38
        background.mesh.visible=false
        s.scene.background=null
        renderer.autoClear=false
        renderer.setRenderTarget(out)
        renderer.clearDepth()
        renderer.render(s.scene,camera)
      }
    }finally{
      s.scene.remove(context)
      background.mesh.visible=true
      s.scene.background=backdrop
      renderer.setRenderTarget(null)
      renderer.autoClear=clear
    }
  }
  function dispose(){
    blood.dispose()
    s.dispose()
  }
  return {scene:s.scene,camera:s.camera,draw,mounted,sites,podocytes,cells,vessels,model,layer,blood,sleeves,tuft:cells.find(m=>m.geometry===tuft.geometry)!,dispose}
}
