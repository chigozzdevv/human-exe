import {
  Mesh, Scene, ShaderMaterial, Vector4, Vector3, type WebGLRenderer, type WebGLRenderTarget, type OrthographicCamera,
} from 'three'
import type { Body } from '#player'
import type { Vitals } from '../../simulation/vitals.ts'
import type { Observation } from '../../simulation/activity.ts'
import { excitation, kinds, nerveKey, type Nerve } from '../../simulation/nerves.ts'
import { applyPose, poseUniforms, stepShader, type Posture } from '../muscle/joints.ts'
import { gastricMotion } from './attachment.ts'
import type { Anatomy } from '../atlas/assets.ts'
import { followChest,heartMotion } from '../heart/motion.ts'
import { ease } from '../atlas/journey.ts'
import type { View } from '../atlas/state.ts'
import { fascicles } from './paths.ts'

export function neuralView(view:View,span:number,state?:Observation) {
  const key=nerveKey(view.focus)
  if(key)return {kind:key,strength:1,context:.18}
  if(view.focus==='spinal_cord')return {strength:.46,context:1}
  if(view.focus||view.surface==='slice')return
  if(view.system==='nerves')return {strength:1,context:1}
  const target=state?.inspection
  if(target==='vagus'||target==='phrenic'||target==='motor'||target==='diaphragm')
    return {kind:(target==='diaphragm'?'phrenic':target) as Nerve,strength:1,context:0}
  if(target||!state)return
  const range=ease(span,.054,.18)*(1-ease(span,.71,1.31))
  if(state.mode==='breathing'&&state.progress<.436)
    return {kind:'phrenic' as const,strength:.92*range*ease(state.progress,.009,.12)*(1-ease(state.progress,.31,.436)),context:0}
  if(state.mode==='effort')
    return {kind:'motor' as const,strength:.8*range*ease(state.progress,.455,.53)*(1-ease(state.progress,.635,.71)),context:0}
}

export function peripheral(body:Body,origin:Vector3) {
  const scene=new Scene()
  let prior:Anatomy['digestive']
  let gastric:ReturnType<typeof gastricMotion>|undefined
  const material=new ShaderMaterial({
    transparent:true,depthWrite:true,defines:{LOWER_BODY:1},
    uniforms:{
      ...poseUniforms(),origin:{value:origin},breath:{value:0},clock:{value:0},span:{value:1},
      center:{value:new Vector3()},beat:{value:0},anterior:{value:new Vector3()},posterior:{value:new Vector3()},
      firing:{value:new Vector4()},selected:{value:-1},strength:{value:1},context:{value:0},
    },
    vertexShader:`
      ${stepShader}
      ${followChest}
      ${heartMotion}
      uniform vec3 origin,center,anterior,posterior;
      uniform float beat;
      uniform float breath,selected,context;
      uniform vec4 firing;
      attribute vec4 strand;
      attribute vec3 bundle;
      varying vec3 cable,N;
      varying vec4 flux;
      void main(){
        vec3 p=position;
        N=normalMatrix*normal;
        stepLeg(p,N);
        bool cardiac=bundle.x==${kinds.indexOf('cardiac')}.;
        bool gastric=bundle.x==${kinds.indexOf('gastric')}.;
        if(cardiac)p=contractHeart(p,center,beat*strand.w);
        if(gastric)p+=(bundle.z>0.?anterior:posterior)*strand.w;
        p=thorax(p,origin,breath);
        float groupId=bundle.y;
        bool returning=groupId==2.;
        bool show=bundle.x==selected||selected<0.
          ||(selected==${kinds.indexOf('motor')}.&&groupId==3.)
          ||(selected==${kinds.indexOf('vagus')}.&&(groupId==2.||cardiac||gastric));
        float activity=groupId==1.?firing.x:returning?firing.y:groupId==3.?(bundle.z>0.?firing.z:firing.w):0.;
        cable=strand.xyz;
        flux=vec4(activity,returning?-1.:1.,show?1.:context,selected==bundle.x?1.:0.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float clock,span,strength;
      varying vec3 cable,N;
      varying vec4 flux;
      void main(){
        float alpha=flux.z*strength;
        if(alpha<.003)discard;
        vec3 n=normalize(N);
        vec3 key=normalize(vec3(-.36,.77,.73));
        float rim=pow(1.-clamp(abs(n.z),0.,1.),2.);
        float longitudinal=atan(cable.z,cable.y+.0001);
        float h=sin(longitudinal*13.+.33*sin(cable.x*.63)+.77*sin(cable.x*.214+longitudinal*3.));
        float glint=pow(max(0.,dot(n,normalize(key+vec3(0.,0.,1.)))),16.);
        vec3 sheath=mix(vec3(.8,.55,.32),vec3(1.,.91,.69),.51+.19*flux.w+.18*h*(1.-smoothstep(.04,.22,span)));
        vec3 tissue=sheath*(.70+.27*dot(n,key))+.15*glint+.14*rim;
        float phase=fract(clock*.91-flux.y*cable.x/243.);
        float pulse=exp(-phase*13.)+exp(-(1.-phase)*49.);
        vec3 light=flux.y<0.?vec3(.17,.88,1.):vec3(1.,.67,.19);
        vec3 color=mix(tissue,light,.45*flux.x)+(.16+1.7*pulse)*flux.x*light;
        gl_FragColor=vec4(color,alpha);
      }`,
  })
  const mesh=new Mesh(fascicles(body),material)
  mesh.frustumCulled=false
  scene.add(mesh)
  function draw(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null,
    show:NonNullable<ReturnType<typeof neuralView>>,vital:Vitals,state:Observation|undefined,stance:Posture,clock:number,atlas:Anatomy,distention:number) {
    const u=material.uniforms
    const f=excitation(vital,state?.physiology)
    u.firing.value.set(f.inspiratory,f.stretch,f.left,f.right)
    if(prior!==atlas.digestive){
      prior=atlas.digestive
      gastric=prior?gastricMotion(prior):undefined
    }
    if(gastric){
      gastric.anterior(u.anterior.value,distention)
      gastric.posterior(u.posterior.value,distention)
    }else{
      u.anterior.value.setScalar(0)
      u.posterior.value.setScalar(0)
    }
    atlas.bounds.get('heart')!.getCenter(u.center.value)
    u.beat.value=vital.heart.beat
    u.clock.value=clock%100
    u.breath.value=vital.lung.breath
    u.context.value=show.context
    u.strength.value=show.strength
    u.span.value=camera.top-camera.bottom
    u.selected.value=show.kind?kinds.indexOf(show.kind):-1
    applyPose(material,stance)
    const was=renderer.autoClear
    renderer.autoClear=false
    renderer.setRenderTarget(out)
    try {renderer.clearDepth();renderer.render(scene,camera)}
    finally {renderer.setRenderTarget(null);renderer.autoClear=was}
  }
  return {mesh,draw,dispose(){
    mesh.geometry.dispose()
    material.dispose()
    scene.clear()
  }}
}
