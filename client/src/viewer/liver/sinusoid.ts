import {FrontSide,PlaneGeometry,type WebGLRenderer,type WebGLRenderTarget} from 'three'
import type {Frame} from '#player'
import type {Medicine} from '../../simulation/medicine/index.ts'
import type {Transport} from '../../simulation/transport.ts'
import {ease,type Framing} from '../atlas/journey.ts'
import {scatter} from '../flow/particles.ts'
import type {VascularModel} from '../flow/routes.ts'
import {localCamera,type Mount} from '../micro/registration.ts'
import {slide,type Slide} from '../micro/slide.ts'
import {lobules} from '../texture.ts'
import {enzyme as catalyst} from './enzyme.ts'
import {field,objective} from './lens.ts'
import {liverSample,liverUnit,micron,type LiverField} from './lobule.ts'
import {perfusion} from './perfusion.ts'
import {plates} from './plates.ts'
import {reticulum,type Hepatocyte} from './reticulum.ts'
import {conduit} from './tributaries.ts'

type Flow=Medicine|Transport|LiverField

function surroundings(s:Slide){
  const tissue=s.membrane(0x913d31,.51,1,.0091,{
    common:lobules,
    color:`
      vec3 cell=septa(.00114*P+vec3(.089*a,.081*b,.11*g));
      float line=1.-smoothstep(0.,.04,cell.x);
      color*=.64+cell.z*.56;
      color+=vec3(.084,.038,.031)*line*(.54+b);
      color+=vec3(.04,.006,.011)*(1.-smoothstep(.11,.14,cell.y));
    `,
  })
  const back=s.put(new PlaneGeometry(240000,240000),tissue)
  back.position.z=-1870
  const middle=s.membrane(0xa04a39,.53,.999,.091,{
    opacity:`opacity*(1.-smoothstep(3400.,5940.,length(P.xy)))`,
    common:lobules,
    fragment:`
      float ridge=fleck(P*.0036);
      vec3 fine=septa(P*.0467+vec3(.45*ridge,.16*fleck(P*.067),.17*ridge));
      float nucleus=1.-smoothstep(.14,.225,fine.y);
    `,
    normal:'gradient(normalize(N),1.35*fine.x+.39*nucleus)',
    color:`
      color*=.69+.53*fine.z;
      color+=vec3(.069,.026,.017)*(1.-smoothstep(0.,.075,fine.x));
      color=mix(color,vec3(.058,.014,.031)*(1.+a),.74*nucleus);
    `,
  })
  middle.depthWrite=false
  const sample=s.put(new PlaneGeometry(12040,12040,86,86),middle)
  sample.renderOrder=-3
  const pos=sample.geometry.attributes.position
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i)
    pos.setZ(i,-93-32*Math.sin(.004*x+.002*y)-19*Math.cos(.006*y)-31*scatter(i))
  }
  sample.geometry.computeVertexNormals()
  return (span:number)=>{
    back.visible=span>1800
    sample.visible=span>99&&span<18900
    middle.uniforms.opacity.value=ease(span,99,149)*(1-ease(span,5800,18500))
  }
}

export function sinusoid(vessels:VascularModel) {
  const s=slide(0x28101a,true,.65)
  const unit=liverUnit(vessels)
  const vesselsAtSite=conduit(unit,vessels)
  const lens=localCamera(micron,true)
  const shell=s.membrane(0xc36265,.32,.27,.64,{
    ...lens.attachment,
    opacity:`opacity*(.7+.68*rim+smoothstep(25.,66.,abs(P.x)-153.))*
      (1.-smoothstep(.41,1.21,abs(dz-near-.38*range)/range))`,
  })
  Object.assign(shell.uniforms,lens.attachment.uniforms)
  shell.side=FrontSide
  s.put(vesselsAtSite.surface,shell)
  const backdrop=surroundings(s)
  const walls=vesselsAtSite.passages.map(({wall},i)=>{
    const mat=s.membrane([0x85445a,0xb12d34,0x743c5c][i],.35,.68,.045,{
      ...lens.attachment,
      opacity:`opacity*(.5+.86*rim)*(1.-smoothstep(.29,1.13,abs(dz-near-.38*range)/range))`,
    })
    Object.assign(mat.uniforms,lens.attachment.uniforms)
    return s.put(wall,mat)
  })
  const {focus,opening}=plates(s,unit)
  const enzyme=focus.clone()
  const flow=perfusion(s,unit,vesselsAtSite)
  let section:ReturnType<typeof reticulum>|undefined
  let surface:Hepatocyte|undefined
  let site:ReturnType<typeof catalyst>|undefined
  function prepare(key?:string){
    if(key&&surface&&key!==site?.key){
      site?.dispose()
      site=catalyst(s,key,surface,focus)
    }
    return {scene:s.scene,camera:s.camera}
  }
  function attach(tissue:Hepatocyte) {
    surface=tissue
    enzyme.addVectors(focus,tissue.location)
    section??=reticulum(s,tissue,focus)
    return section
  }
  function view(frame:Frame,m:Flow,phase:number){
    const sample=liverSample(m)
    const effect='at' in m||'formation'in m?sample.formation:1-Math.exp(-sample.formation*8)
    const active='enzyme' in m&&!!m.enzyme&&(frame.inspecting||effect>0)
    if(active)prepare(m.enzyme)
    const pose=objective(phase,active||'microscope' in m&&!!m.microscope,!!section,effect>0,focus,enzyme,active?site:undefined)
    return {pose,sample,effect}
  }
  function guided(base:Framing,frame:Frame,m:Flow,aspect:number,phase=frame.progress,motion?:Mount['motion']){
    const {pose}=view(frame,m,phase)
    return field(base,pose,phase,aspect,unit,vesselsAtSite,motion)
  }
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,m:Flow,phase:number,clock:number,mount?:Mount){
    const {pose,sample,effect}=view(frame,m,phase)
    const aligned=mount&&lens.align(mount.camera,unit,mount.motion)
    const {center,detail,yaw,pitch}=pose
    const span=aligned?.span??pose.span/frame.pose.zoom
    opening.value=ease(detail,0,.53)
    if(section)section.visible=detail>.006
    site?.activate(pose.contact,pose.yaw+(mount?-1:1)*frame.pose.yaw,pose.pitch+(mount?-1:1)*frame.pose.pitch)
    backdrop(span)
    for(const wall of walls){
      wall.visible=span>368
      wall.material.uniforms.opacity.value=.79*ease(span,368,720)
    }
    if(!aligned)lens.attachment.uniforms.correction.value=0
    flow.draw(renderer,clock,sample,effect,detail,enzyme,span,aligned?.bend)
    if(aligned) {
      const {camera,distance}=aligned
      s.mounted(renderer,out,camera,distance-span*.38,span)
    }else if(pose.contact)s.parallel(renderer,out,frame,pose,Math.max(.035,pose.span*9))
    else s.render(renderer,out,frame,center,pose.span,yaw,pitch)
  }
  function illuminate(phase:number,light?:Float32Array){
    const {link}=vesselsAtSite.passages[phase>.5?2:0]
    const weight=ease(phase,.024,.083)*(1-ease(phase,.143,.173))+ease(phase,.744,.773)*(1-ease(phase,.801,.842))
    if(light)for(let j=0;j<light.length;j++)light[j]+=((j===link.route?1.91:.19)-light[j])*weight
    return {light,patch:link.patch,weight}
  }
  function dispose(){
    site?.dispose()
    flow.dispose()
    s.dispose()
  }
  return {draw,guided,illuminate,attach,prepare,dispose,unit,vessels,scene:s.scene,camera:s.camera}
}
