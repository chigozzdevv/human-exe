import {
  Mesh, OrthographicCamera, PlaneGeometry, ShaderMaterial,
  Vector3, WebGLRenderTarget, type WebGLRenderer,
} from 'three'
import { clearanceAt,intestinalPhase } from '../../player/transit.ts'
import { focusFold,registerVillus,bendView } from '../gut/site.ts'
import { leadingSip } from '../../simulation/oral.ts'
import type { Frame, Pose } from '#player'
import type { Renal } from '../renal/fit.ts'
import {renalPose} from '../renal/lens.ts'
import type { Anatomy } from './assets.ts'
import { approach, corticalBlend, ease, frameCamera, type Framing } from './journey.ts'

import { circulationView,type Motion } from '../flow/course.ts'
import { bridgeCamera } from '../micro/barrier.ts'
import { landmark } from '../liver/lobule.ts'
import { capillary, cellSurface } from '../flow/cortex.ts'

export function pocketDepth(frame: Frame) {
  return ease(frame.progress,0,.26)*(1-ease(frame.progress,.74,1))
}

function pullback(t:number){
  const ramp=.13
  const x=Math.max(0,Math.min(1,(t-.56)/.37))
  const eased=x<ramp?x*x/(2*ramp):x>1-ramp?1-ramp-(1-x)**2/(2*ramp):x-.5*ramp
  return eased/(1-ramp)
}

export function guided(a: Anatomy, base: Framing, frame: Frame, aspect=1.5, renal?:Renal,motion?:Motion,filter=true,liverView?:(base:Framing)=>Framing) {
  const portrait=1/Math.min(1,aspect)
  if (a.scale==='cortical' && a.capillary) {
    const entry=bridgeCamera(a.capillary,aspect,1)
    const middle=capillary.clone().lerp(cellSurface,.61)
    const span=38.6/Math.min(1,aspect**.6)
    const panorama=approach(entry,middle,span,1,2.72,.34)
    if(frame.view==='synapse'&&a.cortex)return approach(base,a.cortex.contact,1.82/Math.min(1,aspect**.57),1,3.21,.07)
    if(frame.view==='surface')return approach(panorama,cellSurface,12*portrait,1,2.25,.53)
    if(frame.view==='cell')return approach(entry,middle,span,frame.inspecting?1:ease(frame.progress,corticalBlend.enter[1],.96),2.72,.34)
    if(frame.view==='back')return approach(entry,middle,span,1-ease(frame.progress,0,corticalBlend.leave[0]),2.72,.34)
    if(frame.view==='receptor')return approach(panorama,cellSurface,3.1*portrait,pocketDepth(frame),2.27,.57)
  }
  if (a.scale !== 'body') return base
  const { view, inspecting } = frame
  const p=view==='gut'&&!inspecting?intestinalPhase(frame.progress):frame.progress
  const gut = a.bounds.get('small_intestine') ?? a.bounds.get('stomach')
  const liver = a.bounds.get('liver')
  if (!gut || !liver) return base
  const network = a.vessels!.branches
  const portal = network.find(b=>b.from==='portal')!.stations[0].p
  const torso = approach(base,portal,.53,1,.48,.09)
  const junction=approach(base,portal,.129*portrait,1,.42,.065)
  if(inspecting && ['sinusoid','hepatocyte','cyp','conversion'].includes(view)) return approach(base,landmark(a.vessels!),.024*portrait,1,.57,.12)
  if(inspecting && renal && ['glomerulus','tubule','bladder','ureter'].includes(view)) {
    const {tuft,tubule,canal}=renal.sides[1]
    const target=view==='glomerulus'?tuft:view==='tubule'?tubule.getPointAt(.49):view==='ureter'?canal.getPointAt(.48):renal.reservoir
    return approach(base,target,(view==='glomerulus'||view==='tubule'?.045:view==='ureter'?.265:.17)*portrait,1,3.08,.06)
  }
  if(inspecting && view==='swallow' && a.digestive) {
    const sip=!frame.run.track&&frame.run.field?.(frame.minutes).boluses[0]
    return approach(base,a.digestive.swallow.getPointAt(sip?(sip.head+sip.tail)/2:.55),.223*portrait,1,.32,.08)
  }
  if(inspecting && ['heart','stomach','lungs','kidney','liver','gut'].includes(view)) {
    const key=({lungs:'lung_l',kidney:'kidney_l',gut:'small_intestine'} as Record<string,string>)[view]??view
    const box=a.bounds.get(key)
    if(box) return approach(base,box.getCenter(new Vector3()),(view==='heart'||view==='stomach'?.18:.28)*portrait,1,view==='kidney'?2.88:.2,.05)
  }
  if(a.digestive && !frame.run.track && frame.run.field && !inspecting) {
    const {swallow,reservoir,stomach}=a.digestive
    const cavity=approach(base,stomach,.175*portrait,1,.32,.11)
    const pylorus=approach(cavity,reservoir.getPoint(.87),.123*portrait,1,-.18,.14)
    if(view==='body') {
      const sip=swallow.getPointAt(leadingSip(frame.run.field(frame.minutes)))
      const track=approach(base,sip,.185*portrait,ease(p,0,.254),-.51+.56*p,.026)
      return approach(track,cavity.center,cavity.span,ease(p,.706,.936),cavity.yaw,cavity.pitch)
    }
    if(view==='stomach') {
      const fill=approach(cavity,stomach.clone().lerp(reservoir.getPoint(.58),.34),.144*portrait,ease(p,0,.55),.08,.07)
      return approach(fill,pylorus.center,pylorus.span,ease(p,.6,1),pylorus.yaw,pylorus.pitch)
    }
    if(view==='gut') {
      const fold=bendView(a.digestive,pylorus,frame.values,p,portrait)
      const tap=registerVillus(a.digestive,a.vessels!)
      const entry=focusFold(fold.framing,tap,p,aspect,fold.arrival*ease(p,.176,.234),'portal')
      const rise=pullback(p)
      if(!rise||!fold.arrival)return entry
      const target=p<.781?entry.center:circulationView(a.vessels!).portal(p)
      const arc=ease(p,.868,1)
      const first=approach(entry,target,junction.span,rise,-.24,.06)
      const view=approach(first,target,first.span,arc,junction.yaw,junction.pitch)
      view.center.copy(target)
      return view
    }
  }
  if (view === 'body' && !inspecting) {
    const throat=a.bounds.get('pharynx')!.getCenter(new Vector3())
    const target=throat.lerp(portal,ease(p,.14,.92))
    return approach(base,target,.53,ease(p,0,.89),.48,.09)
  }
  if (view === 'gut') {
    if (inspecting) return torso
    const closer=ease(p,.02,.34)*(1-ease(p,.6,.94))
    return approach(torso,gut.getCenter(new Vector3()),.16,closer,.06,.04)
  }
  if (view === 'blood' && !inspecting) {
    return circulationView(a.vessels!).camera(junction,p,portrait,motion)
  }
  if (view === 'liver' || view === 'end') {
    const k = inspecting ? Number(view==='liver') : view === 'end' ? 1-ease(p,0,.83) : ease(p,0,.116)
    const target=landmark(a.vessels!)
    const upper=approach(base,liver.getCenter(new Vector3()),.31*portrait,k,.23,.12)
    const interest=view==='liver'&&!inspecting?ease(p,.086,.304)*(1-ease(p,.56,.78)):0
    const hepatic=liverView?liverView(upper):approach(upper,target,.017*portrait,interest,.57,.21)
    if (!frame.run.track && frame.run.field && !inspecting) {
      if(renal){
        const unit=renal.sides[1]
        const {pelvis,canal,organ}=unit
        const kidney=approach(hepatic,organ,.124*portrait,view==='end'?1:ease(clearanceAt(p).kidney,.798,.836),2.95,.07)
        const nephron=filter?renalPose(kidney,unit,frame,aspect):kidney
        if(view==='liver') return nephron
        const outlet=approach(nephron,pelvis.getPointAt(ease(p,.548,.638)),.113*portrait,ease(p,.541,.608),2.92,.08)
        const down=approach(outlet,canal.getPointAt(ease(p,.582,.763)),.188*portrait,ease(p,.554,.667),3.12,-.07)
        const bladder=approach(down,renal.reservoir,.18*portrait,ease(p,.714,.792),3.14,0)
        const yaw=bladder.yaw+(base.yaw-bladder.yaw)*ease(p,.57,.94)
        const home=approach(base,bladder.center,bladder.span,1-ease(p,.765,.954),base.yaw,bladder.pitch)
        return {...home,yaw}
      }
      const kidney=a.bounds.get('kidney_l')?.getCenter(new Vector3())
      const follow=view==='end'?1-ease(p,.34,.95):ease(p,.68,.98)
      if(kidney) return approach(hepatic,kidney,.24,follow,2.89,.07)
    }
    return hepatic
  }
  return base
}

export function travelPose(model: Anatomy, base: Framing, position: number, aspect: number, direct: boolean, entrance:Vector3): Framing {
  if (position <= 1) return base
  if (direct) {
    if (model.scale==='brain')
      return approach(base,entrance,.00042/Math.min(1,aspect),ease(position,1,3.84),1.51,.1)
    return approach(base,cellSurface,410/Math.min(1,aspect),1-ease(position,2.94,5),Math.PI+.2,.04)
  }
  if (model.scale === 'brain') {
    const t=ease(position,1,1.76)
    const pose=approach(base,entrance,.00032/Math.min(1,aspect**.36),t,1.51,.1)
    const bank=ease(t,0,.26)*(1-ease(t,.31,.91))
    return {...pose,yaw:pose.yaw-.317*bank,pitch:pose.pitch+.075*bank}
  }
  return approach(base,capillary,48/Math.min(1,aspect),1-ease(position,4.37,5),Math.PI+.32,-.06)
}

export function passage(renderer: WebGLRenderer) {
  const layers = [new WebGLRenderTarget(2,2)]
  let active=0
  const camera = new OrthographicCamera()
  const uniforms = { linear:{value:false}, image: {value: layers[0].texture}, opacity: {value:1} }
  const quad = new Mesh(new PlaneGeometry(2,2),new ShaderMaterial({
    uniforms,transparent:true,depthTest:false,depthWrite:false,
    vertexShader:'varying vec2 st; void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader:`varying vec2 st; uniform sampler2D image; uniform float opacity; uniform bool linear;
      void main(){
        vec4 pixel=texture2D(image,st);
        gl_FragColor=vec4(linear?linearToOutputTexel(pixel).rgb:pixel.rgb,opacity);
      }`, 
  }))
  quad.frustumCulled = false
  function overlay(mesh: typeof quad, target: WebGLRenderTarget | null) {
    const was = renderer.autoClear
    renderer.setRenderTarget(target)
    renderer.autoClear=false
    try { renderer.render(mesh,camera) }
    finally { renderer.setRenderTarget(null); renderer.autoClear=was }
  }
  function place(model: Anatomy, pose: Framing, depth: number, aspect: number, direct: boolean, entrance:Vector3, adjustment?: Pose) {
    const base = travelPose(model,pose,depth,aspect,direct,entrance)
    const framing = adjustment ? { ...base, span:base.span/adjustment.zoom, yaw:base.yaw+adjustment.yaw,
      pitch:base.pitch+adjustment.pitch } : base
    frameCamera(camera,framing,aspect,model.scale==='body'?4:model.scale==='brain'?.54:1540)
    if (adjustment) {
      const x = (adjustment.panX ?? 0)*base.span, y = -(adjustment.panY ?? 0)*base.span
      camera.left+=x
      camera.right+=x
      camera.top+=y
      camera.bottom+=y
      camera.updateProjectionMatrix()
    }
    return camera
  }
  function mix(primary: () => void,secondary: (target: WebGLRenderTarget | null) => void,weight: number,linear=false) {
    if (weight<=0) return primary()
    if (weight>=1) return secondary(null)
    // The primary view may itself blend two scales before this layer is composited.
    const layer=layers[active]??=new WebGLRenderTarget(2,2)
    const previous=renderer.getRenderTarget()
    active++
    try{
      layer.setSize(renderer.domElement.width,renderer.domElement.height)
      secondary(layer)
      primary()
      uniforms.image.value=layer.texture
      uniforms.linear.value=linear
      uniforms.opacity.value=weight
      overlay(quad,null)
    }finally{
      active--
      if(renderer.getRenderTarget()!==previous)renderer.setRenderTarget(previous)
    }
  }
  function dispose() {
    for(const layer of layers)layer.dispose()
    quad.geometry.dispose()
    quad.material.dispose()
  }
  function prepare() {
    renderer.initRenderTarget(layers[0])
    return {scene:quad,camera}
  }
  return {mix, place, prepare, dispose}
}
