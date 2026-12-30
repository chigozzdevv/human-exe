import { Euler, Matrix4,type OrthographicCamera,type Vector3,SphereGeometry, type WebGLRenderer,type WebGLRenderTarget } from 'three'
import type { Anatomy } from '../atlas/assets.ts'
import { liningMesh } from './lining.ts'
import type { Frame } from '#player'
import type { CorticalView } from '../../simulation/molecular/cortex.ts'
import { glide,sectionSpan } from '../molecular/scale.ts'
import { sections } from './micrograph.ts'
import { capillary,cellSurface } from '../flow/cortex.ts'
import { suspension,scatter,seed } from '../flow/particles.ts'
import { corpuscles } from './corpuscle.ts'
import { surround } from './glia.ts'
import type { Sample } from '../flow/plexus.ts'
import { corticalFlow,type CorticalSignal } from '../flow/exchange.ts'
import { approach,ease,type Framing } from '../atlas/journey.ts'
import { point,slide } from './slide.ts'

function orientation(axis:Vector3,up:Vector3){
  const normal=axis.clone().cross(up).normalize()
  const matrix=new Matrix4().makeBasis(axis,normal.clone().cross(axis),normal)
  const {x,y,z}=new Euler().setFromRotationMatrix(matrix,'ZXY')
  return [x,y,z] as const
}

export function conduit(sample:Sample) {
  const {site,x,y,stations}=sample
  const direction=capillary.clone().sub(site)
  const theta=Math.atan2(direction.dot(y),direction.dot(x))
  const near=site.clone().sub(capillary).normalize()
  const front=sample.path.getTangent(.5).cross(near).normalize()
  function radial(a:number) {
    return x.clone().multiplyScalar(Math.cos(a+theta)).addScaledVector(y,Math.sin(a+theta))
  }
  function section(i:number,a:number,d=0) {
    const h=Math.max(0,Math.min(stations.length-1,i))
    const j=Math.floor(h)
    const p=sample.surface(j,theta+a,point())
    if(h>j)p.lerp(sample.surface(j+1,theta+a,point()),h-j)
    return d?p.addScaledVector(radial(a),d):p
  }
  const length=stations.length-1
  const edge=section(length*.5,0)
  return {front,section,radial,length,edge}
}

export function corticalSample(base:Framing,aspect:number,focus:number,path?:Sample['routes'][number]){
  if(focus<=0)return base
  const axis=capillary.clone().sub(cellSurface).normalize()
  const target=cellSurface.clone().addScaledVector(axis,.15)
  const cover=1/Math.min(1,aspect**.67)
  const along=ease(focus,0,.66)
  const center=path?path.sample(along,point()):cellSurface
  const near=approach(base,center,1.87*cover,along,1.52,.52)
  const pose=approach(near,target,.359*cover,ease(focus,.54,1),.26,.19)
  if(base.roll)pose.roll=base.roll*(1-along)
  return pose
}

export function bridgeCamera(sample:Sample,aspect:number,phase:number):Framing {
  const {front}=conduit(sample)
  const center=sample.site.clone().lerp(capillary,.56)
  const initial:Framing={center,span:11.9/Math.min(1,aspect**.63),shift:0,
    yaw:Math.atan2(front.x,front.z)-.12,pitch:Math.asin(front.y)-.11}
  const zoom=approach(initial,capillary,6.38/Math.min(1,aspect**.48),ease(phase,.06,.44),initial.yaw+.13,initial.pitch+.04)
  return approach(zoom,capillary,27/Math.min(1,aspect**.46),ease(phase,.44,.82),2.635,.429)
}

export function neuronCamera(start:Framing,cortex:NonNullable<Anatomy['cortex']>,aspect:number,leg:CorticalView){
  const {target,phase}=leg
  const portrait=1/Math.min(1,aspect**.62)
  const plane=cortex.images[target==='terminal'?'inhibitory':target]
  const span=sectionSpan*1e-4*portrait
  if(target==='neuron'){
    const aim=approach(start,plane.center,36.8*portrait,ease(phase,0,.59),2.49,.415)
    const view=approach(aim,plane.center,span,glide(phase,.239,1))
    const align=ease(phase,.68,.976)
    return {...view,yaw:view.yaw+(Math.PI-view.yaw)*align,pitch:view.pitch*(1-align),roll:plane.roll*ease(phase,.142,.862)}
  }
  const middle=capillary.clone().lerp(cellSurface,.63)
  const wide=approach(start,middle,36.8*portrait,ease(phase,0,.373),2.72,.34)
  const t=ease(phase,.307,.753)
  const angle=plane.roll+(target==='terminal'?Math.PI:0)
  const roll=Math.atan2(Math.sin(angle),Math.cos(angle))*ease(phase,.378,.806)
  const {pre,post,contact}=cortex.junctions[target==='excitatory'?'excitatory':'inhibitory']
  const normal=pre.clone().sub(post).normalize()
  const center=target==='terminal'?contact.clone().addScaledVector(normal,.12):contact
  const orbit=Math.sign(normal.x)*.64*ease(phase,.39,.59)*(1-ease(phase,.64,.887))
  const view=approach(wide,center,(target==='terminal'?2.06:1.53)*portrait,t,Math.PI-orbit,.064)
  return {...approach(view,plane.center,span,ease(phase,.651,.965),Math.PI,0),roll}
}

export function barrier(sample:Sample,a:Anatomy){
  const s=slide(0x091523,true)
  const bed=conduit(sample)
  const {section,radial,length}=bed
  const tangent=sample.x.clone().cross(sample.y)
  function lining(u:number,a:number) {
    const i=u*length
    const nucleus=Math.exp(-((i-34)**2/18+(a-.18)**2/.031))
    return .218+.046*Math.sin(u*49-3*a)*Math.sin(u*19+7*a)+.353*nucleus
  }
  const wall=liningMesh(length,72,(u,v,p)=>p.copy(section(u*length,v*Math.PI)))
  const interior=s.membrane(0x9a4849,.65,1,2.1,{
    common:'varying vec2 surface;',
    vertex:'surface=uv;',
    color:`
      float band=.129*sin(6.8*surface.x+6.*surface.y)+.03*sin(20.*surface.x+4.*surface.y);
      float seam=abs(surface.y-.64-band);
      float ridge=smoothstep(.002,.019,seam);
      float fibers=fleck(vec3(surface.x*14.,surface.y*117.,2.1*a));
      float depths=smoothstep(.035,.41,min(surface.y,1.-surface.y));
      color*=vec3(1.26,.749,.64)*(.83+.26*fibers+.16*b);
      color=mix(color,vec3(.048,.007,.013),.36+.47*depths);
      color*=.53+.47*ridge;
      color+=vec3(.29,.088,.061)*smoothstep(.925,1.,g);
    `,
  })
  s.put(wall,interior)
  const outer=s.membrane(0xb78580,.48,1,7.82)
  const abluminal=liningMesh(length,52,(u,v,p)=>p.copy(section(u*length,v*Math.PI,lining(u,v*Math.PI))))
  s.put(abluminal,outer)
  const matrix=s.membrane(0xefaf82,.31,1,8.54)
  const tissue=s.membrane(0xc57d73,.53,1,7.34,{
    common:'varying vec2 field;',
    vertex:'field=uv;',
    color:`
      float border=abs(field.y-.51);
      color*=.685+.35*b+.23*g+.38*smoothstep(.37,.5,border);
      color+=vec3(.064,.016,.009)*(1.-smoothstep(.06,.27,border));
    `,
  })
  const basement=s.membrane(0xd6bd94,.54,1,12.6)
  const nuclei=s.group(12,s.membrane(0x77405c,.39,1,6.11))
  const organelles=s.group(520,s.membrane(0xf6aa75,.24,1,18.4),new SphereGeometry(1,11,6))
  const projections=s.group(2000,s.membrane(0xd89571,.41,.742,14.3),new SphereGeometry(1,6,5))
  for(const [side,a] of [0,Math.PI].entries()) {
    const layer=(shift:number,rise:number)=>{
      return liningMesh(length*2,8,(u,v,p)=>{
        p.copy(section(u*length,a,(shift>0?lining(u,a)+shift:v*lining(u,a))+v*rise))
      })
    }
    s.put(layer(0,0),tissue)
    s.put(layer(.001,.086),basement)
    const turn=orientation(tangent,radial(a))
    const dim=side===0?34:46
    const outline=Array.from({length:length*2+1},(_,i)=>section(i*.5,a,lining(i/(length*2),a)+.082))
    s.line(outline,.036,matrix,192,8)
    for(const j of [dim-27,dim,dim+26]){
      const p=section(j,a,.184)
      nuclei.add(p.x,p.y,p.z,1.89,j===dim?.255:.142,.24,...turn)
    }
    for(let i=0;i<245;i++) {
      const h=length*scatter(i+135*side+43)
      const p=section(h,a,(.17+.66*scatter(6*i))*lining(h/length,a))
      p.addScaledVector(bed.front,.043)
      const r=.011+.023*seed(11*i)
      organelles.add(p.x,p.y,p.z,r*(.92+3*seed(i)),r,r,...turn)
    }
    for(let i=0;i<990;i++){
      const h=12+55*scatter(i*7+81)
      const angle=a+(side?-1:1)*Math.pow(seed(i),2.2)*1.25
      const p=section(h,angle,-.082)
      const size=.011+.013*seed(i*71)
      projections.add(p.x,p.y,p.z,size,.052+.095*scatter(i+11),size,...orientation(tangent,radial(angle)))
    }
  }
  const pericyte=s.membrane(0x8a4759,.32,1,7.17)
  for(const i of [17,33,55,72]){
    const course=Array.from({length:46},(_,k)=>{
      const t=k/45
      const h=i+2.71*Math.sin(1.61*t)+.43*Math.sin(13*t)
      return section(h,Math.PI*t,lining(h/length,t*Math.PI)+.137)
    })
    s.line(course,.093,pericyte,72,10)
    for(const sign of [-1,1]){
      const strand=Array.from({length:22},(_,k)=>section(i+sign*k*.44,Math.PI*.055*Math.sin(k*.073),.448))
      s.line(strand,.081,pericyte,46,10)
    }
  }
  const tissueView=surround(s,sample,a,bed)
  const slices=a.cortex&&sections(s,a.cortex.images)
  const blood=corpuscles(s,sample)
  const dust=suspension(170)
  s.scene.add(dust.points)
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,signal:CorticalSignal,phase:number,clock:number,leg?:CorticalView,focus=0) {
    const {clientWidth:w,clientHeight:h}=renderer.domElement
    const entry=bridgeCamera(sample,w/h,phase)
    const view=leg&&a.cortex?neuronCamera(entry,a.cortex,w/h,leg):entry
    const base=corticalSample(view,w/h,focus,sample.routes[0])
    tissueView(base.span/frame.pose.zoom,false,leg?.target,leg?.phase)
    slices?.update(leg?.target,leg?.phase,frame.inspecting)
    blood.update(clock)
    dust.begin(renderer.domElement.height,renderer.getPixelRatio(),0,29,(1-ease(leg?.phase??0,.396,.74))*(1-ease(focus,.041,.39)))
    corticalFlow(sample,clock,signal,(p,d,a,k)=>dust.add(p,d*(.23+.33*ease(phase,.64,.93)),a,k))
    dust.end()
    s.parallel(renderer,out,frame,base,120,ease(focus,.08,.51))
  }
  function mounted(renderer:WebGLRenderer,out:WebGLRenderTarget|null,camera:OrthographicCamera,clock:number,
    {contact,phase,sampling,inspecting}:{contact:boolean,phase:number,sampling?:boolean,inspecting?:boolean}) {
    const span=camera.top-camera.bottom
    tissueView(span,contact,phase?'neuron':undefined,phase)
    slices?.update(phase?'neuron':undefined,phase,inspecting)
    blood.update(clock)
    dust.points.visible=false
    const depth=(camera.far-camera.near)*.75
    if(sampling){
      const section=camera.clone()
      section.near=Math.max(camera.near,depth-1.26*span)
      section.updateProjectionMatrix()
      return s.mounted(renderer,out,section,depth-.38*span,span)
    }
    s.mounted(renderer,out,camera,depth-.38*span,span)
  }
  return {sample,blood,draw,mounted,scene:s.scene,camera:s.camera,dispose(){slices?.dispose();s.dispose();dust.dispose()}}
}
