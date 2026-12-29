import { Color,Mesh,ShaderMaterial,Scene,Vector3,type OrthographicCamera,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import { projectTissue,respiratoryPose,type RespiratoryPose } from '../heart/motion.ts'
import { noise } from '../texture.ts'
import { approach,ease,type Framing } from '../atlas/journey.ts'
import type { Visit } from '../../simulation/itinerary.ts'
import { density,fraction,seed } from '../flow/particles.ts'
import { parcelField,sampleLumen } from '../flow/volume.ts'
import { taper } from '../flow/taper.ts'
import { microscope } from '../microscope.ts'
import { granules,secretoryBed,type Signal } from './granules.ts'
import type { Gland } from './fit.ts'

export function closeup(v?:Visit,zoom=1) {
  if(!v)return
  if(!v.locked&&v.site==='binding'&&v.from==='islet'&&v.phase<.23)return {weight:1,approach:1,under:true}
  if(v.site!=='medulla'&&v.site!=='islet')return
  const hold=v.next==='binding'
  const weight=v.locked?1:ease(v.phase,.216,.318)*(hold?1:1-ease(v.phase,.723,.804))
  const approach=v.locked?1:ease(v.phase,.098,.422)*(hold?1:1-ease(v.phase,.653,.897))
  // Keep the local capillaries in frame until the molecular lens has pulled back.
  const focus=ease(Math.log(zoom),0,Math.log(3.2))
  return {weight:weight+(1-weight)*ease(focus,.14,.62),approach:approach+(1-approach)*focus,under:false}
}

export function endocrinePose(pose:Framing,aspect:number,visit:Visit,region:Gland,motion:RespiratoryPose,detail=closeup(visit)) {
  if(!detail)return pose
  const anterior=region.organ==='pancreas'
  const k=1/Math.min(1,aspect**.74)
  const center=motion.point(region.site)
  const near=approach(pose,center,k*.000251,detail.approach,anterior?.17:-2.94,.106)
  const inspect=detail.under?1:ease(visit.phase,.38,.501)*(visit.next==='binding'?1:1-ease(visit.phase,.563,.722))
  return approach(near,center,k*.000063,inspect,anterior?-.21:-3.38,-.15)
}

export function endocrine(region:Gland,pose=respiratoryPose()) {
  const aligned=region.frame.clone()
  const center=new Vector3()
  const count=116
  const field=granules(region.organ)
  const dots=parcelField(count*2+field.capacity,.00125)
  const range={value:1}
  const capillary=(tint:number,channel:number)=>new ShaderMaterial({
    uniforms:{...pose.uniforms,...dots.uniforms,range,channel:{value:channel},color:{value:new Color(tint)},opacity:{value:1}},
    transparent:true,
    vertexShader:`${projectTissue}
      varying vec3 N;
      void main(){N=normalMatrix*normal;gl_Position=projectTissue(position);}`,
    fragmentShader:`${sampleLumen}
      uniform vec3 color;
      uniform float opacity,range,channel;
      varying vec3 N;
      void main(){
        vec3 n=normalize(N);
        float rim=pow(1.-abs(n.z),1.6);
        float key=clamp(.71+.36*dot(n,normalize(vec3(-.5,.68,.46))),.26,1.);
        vec2 local=suspended(range,channel);
        vec3 sampleColor=mix(vec3(.974,.621,.264),vec3(.58,.37,.94),local.y);
        vec3 tissue=mix(color*key,sampleColor,local.x*(.91-.6*rim));
        gl_FragColor=vec4(tissue+.13*rim,opacity*(.86+.44*rim));
        #include <colorspace_fragment>
      }`,
  })
  const scene=new Scene(),lens=microscope()
  const adrenal=region.organ==='adrenal'
  const membrane=new Mesh(region.part.geometry,new ShaderMaterial({
    uniforms:{...pose.uniforms,tint:{value:new Color(adrenal?0xe69941:0xe0a275)},opacity:{value:1}},
    transparent:true,depthWrite:false,
    vertexShader:`${projectTissue}
      varying vec3 vN,q;
      void main(){
        q=(modelMatrix*vec4(position,1.)).xyz*539.;
        vN=normalMatrix*normal;
        gl_Position=projectTissue(position);
      }`,
    fragmentShader:`
      uniform vec3 tint;
      uniform float opacity;
      varying vec3 vN,q;
      `+noise+`
      void main(){
        float lobe=fleck(q*.72)+.23*fleck(q*2.68);
        float vein=1.-smoothstep(.002,.043,abs(fleck(q*.34+lobe*.31)-.54));
        float grains=fleck(q*8.)*(1.-smoothstep(.2,1.,length(fwidth(q))));
        vec3 n=gradient(normalize(vN),1.3*lobe-.42*vein+.22*grains);
        float key=clamp(.55+.48*dot(n,normalize(vec3(-.5,.68,.46))),.08,1.);
        float rim=pow(1.-abs(n.z),2.1);
        vec3 color=mix(tint,tint*vec3(.64,.12,.21),vein*.57);
        color*=(.52+.61*key)*(.76+.42*lobe);
        color+=vec3(1.,.89,.72)*(.52*highlight(n)+.22*rim);
        gl_FragColor=vec4(color,(.69+.27*rim)*opacity);
        #include <colorspace_fragment>
      }`,
  }))
  membrane.matrixAutoUpdate=false
  membrane.matrix.copy(region.part.matrixWorld)
  const inletRadius=(t:number)=>13e-6+.00087*(1-t)**1.64
  const outletRadius=(t:number)=>13e-6+.0012*t**1.76
  const supply=new Mesh(taper(region.inlet,inletRadius,114,15,2),capillary(0xc84136,0))
  const drain=new Mesh(taper(region.outlet,outletRadius,114,15,-2),capillary(0x546caa,1))
  const bed=secretoryBed()
  const bridge=bed.curves.map((curve,i)=>new Mesh(taper(curve,()=>6.48).applyMatrix4(region.frame),
    capillary(0xba525b,2+i)))
  scene.add(membrane,supply,drain,...bridge)
  const inverse=region.frame.clone().invert()
  field.s.put(supply.geometry.clone().applyMatrix4(inverse),field.s.membrane(0xdb4852,.17,.7,.32))
  field.s.put(drain.geometry.clone().applyMatrix4(inverse),field.s.membrane(0x8b5061,.14,.56,.31))
  const p=new Vector3(),q=new Vector3()
  function draw(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null,
    weight:number,signal:Signal,clock:number) {
    const span=camera.top-camera.bottom
    membrane.material.uniforms.opacity.value=.99*weight*ease(span,.0006,.009)
    supply.material.uniforms.opacity.value=drain.material.uniforms.opacity.value=weight*.73
    for(const m of bridge)m.material.uniforms.opacity.value=weight*.75
    range.value=camera.far-camera.near
    dots.begin()
    for(let i=0;i<count;i++) {
      const t=fraction(seed(i)+clock*.486)
      region.outlet.getPointAt(t,p)
      const r=outletRadius(t)
      dots.add(pose.point(p,q),r*.65,r,density(signal.concentration,i),Number(!adrenal),1)
      if(signal.glucose!=null) {
        region.inlet.getPointAt(t,p)
        const radius=inletRadius(t)
        dots.add(pose.point(p,q),radius*.65,radius,density(signal.glucose,i),0,0)
      }
    }
    field.carried(clock,signal,(site,weight,i)=>{
      p.copy(site).applyMatrix4(region.frame)
      dots.add(pose.point(p,q),.98e-6,6.48e-6,weight,Number(!adrenal),i+2)
    })
    dots.resolve(renderer,camera,out)
    const clear=renderer.autoClear
    renderer.autoClear=false
    renderer.setRenderTarget(out)
    try{renderer.clearDepth();renderer.render(scene,camera)}
    finally{renderer.setRenderTarget(null);renderer.autoClear=clear}
  }
  function detail(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null,
    signal:Signal,clock:number) {
    field.advance(clock,signal,out?.height??renderer.domElement.height,renderer.getPixelRatio())
    const local=lens.mount(camera,aligned.setPosition(pose.point(region.site,center)))
    field.s.mounted(renderer,out,local,1992,Math.max(96,(local.top-local.bottom)*.35))
  }
  return {region,draw,detail,dispose(){
    for(const m of [supply,drain,...bridge]){m.geometry.dispose();m.material.dispose()}
    membrane.material.dispose()
    dots.dispose()
    field.dispose()
  }}
}
