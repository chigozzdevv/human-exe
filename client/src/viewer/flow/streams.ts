import { exchangeStart } from '../muscle/connection.ts'
import { contraction, strain } from '../muscle/contraction.ts'
import { samplePalette,steps } from './palette.ts'
import { acinarMotion,expansion } from '../chest/motion.ts'
import { noise } from '../texture.ts'
import { visibility } from '../visibility.ts'
import { stepShader,poseUniforms,applyPose,type Posture } from '../muscle/joints.ts'
import { cardiacOrigin, chestMargin, followChest } from '../heart/motion.ts'
import { Raycaster, ShaderMaterial, Vector2, Vector3, type OrthographicCamera,
  type WebGLRenderer, type WebGLRenderTarget } from 'three'
import { circulation } from '../../simulation/circulation.ts'
import { distribution,type Concentrations } from './markers.ts'
import { local,station } from '../../simulation/regional.ts'
import { attenuation } from './particles.ts'
import { lumenField } from './column.ts'
import { sampleLumen } from './volume.ts'
import { parcel, oxygenation, passed, allocation } from '../../simulation/perfusion.ts'
import { vitals, type Vitals } from '../../simulation/vitals.ts'
import type { VascularModel } from './routes.ts'
import type { Anatomy } from '../atlas/assets.ts'
import { probe,reading } from './pick.ts'
import type { Point } from '../gestures.ts'

export type Territory='pelvic'|'urinary'
function branchesFor(target:RegExp) {
  return new Set(circulation.female
    .filter(loop=>loop.edges.some(e=>target.test(e.from)))
    .flatMap(loop=>loop.edges.map(e=>e.index)))
}

export const territory={
  pelvic:branchesFor(/(?:Pelvic|Gonad)$/),
  urinary:branchesFor(/(?:Kidney|Vesical)$/),
}

export function perfuse(model: VascularModel, tick: number, selected: number | null, source?:Concentrations,sample:Vitals=vitals(tick),region?:Territory,light?:Float32Array) {
  const { branches, pulses, signal, tracer, offsets } = model
  const volumes=allocation[model.body]
  function color(index:number,slot:number,t:number){
    const parent=station(source?.levels[index]??0,source?.gradient?.[index]??0,t)
    const product=station(source?.products?.[index]??0,source?.productGradient?.[index]??0,t)
    const total=parent+product
    model.relative[slot]=parent
    tracer.setXYZW(slot,attenuation(product),t*volumes[index].transit,attenuation(total),total?product/total:0)
    return attenuation(parent)
  }
  for(const row of pulses)row.fill(0)
  const joints=new Map<string,number>()
  if(light)for(const {from,to,index}of branches){
    const weight=light[index]
    joints.set(from,Math.max(joints.get(from)??0,weight))
    joints.set(to,Math.max(joints.get(to)??0,weight))
  }
  for (const packet of distribution[model.body]) {
    const { index, fraction } = parcel(packet.loop,tick+packet.offset,sample)
    if(sample.work && branches[index].pool!=='heart' && branches[index].pool!=='pulmonary') continue
    const center = branches[index].stationAt(fraction)
    const row = pulses[index]
    for (let i=Math.max(0,Math.ceil(center-3));i<=Math.min(row.length-1,center+3);i++) {
      row[i] += Math.exp(-.88*(i-center)**2)
    }
  }
  for (const { index } of branches) {
    if(sample.work && branches[index].pool!=='heart' && branches[index].pool!=='pulmonary') {
      const ml=allocation[model.body][index].ml
      const count=Math.max(1,Math.round(ml/12))
      const position=passed(branches[index],sample)/ml
      for(let j=0;j<count;j++) {
        const center=branches[index].stationAt((position+j/count)%1)
        for(let i=Math.max(0,Math.ceil(center-3));i<=Math.min(pulses[index].length-1,center+3);i++)
          pulses[index][i]+=Math.exp(-.88*(i-center)**2)
      }
    }
    const violet=attenuation(source?.products?.[index]??0)
    const branch=branches[index]
    const turns=passed(branch,sample)*60/branch.flow
    signal.setXY(index,violet,turns-Math.floor(turns))
    const finer=region&&/(?:Vesical|Gonad|Pelvic)$/.test(branches[index].from)
    const emphasis=light?.[index]??(region?(territory[region].has(index)&&!finer?1.36:0):selected==null?1:index===selected?1.7:.22)
    const entry=joints.get(branch.from)??emphasis,exit=joints.get(branch.to)??emphasis
    const row = pulses[index]
    for (let j=0;j<row.length;j++) {
      const wave = 1-Math.exp(-1.8*row[j])
      const t=branch.phaseAt(j)
      const red=oxygenation(branch,t,sample)
      const gold=color(index,offsets[index]+j,t)
      signal.setXYZW(offsets[index]+j,wave,gold,red,branch.lighting(j,emphasis,entry,exit))
    }
  }
  for(const [parent,start]of model.exchange){
    const startAt=model.muscles.some(u=>u.bed.index===parent)?exchangeStart:.417
    const row=pulses[parent]
    const b=branches[parent]
    const emphasis=light?.[parent]??(region?(region==='urinary'&&territory.urinary.has(parent)?1.36:0):
      selected==null?.79:parent===selected?1.51:.15)
    for(let k=0;k<=steps;k++){
      const t=k/steps
      const gold=color(parent,start+k,t)
      const wave=1-Math.exp(-1.8*row[Math.round((row.length-1)*t)])
      const red=oxygenation(b,Math.max(0,Math.min(1,(t-startAt)/(1-2*startAt))),sample)
      signal.setXYZW(start+k,wave,gold,red,emphasis)
    }
  }
  for(const [feeds,slot] of model.blends){
    let parent=0,product=0
    if(source)for(const feed of feeds){
      const value=local(source,feed.route,feed.position)
      parent+=value.parent*feed.share
      product+=value.product*feed.share
    }
    const total=parent+product
    model.relative[slot]=parent
    tracer.setXYZW(slot,attenuation(product),0,attenuation(total),total?product/total:0)
  }
  model.texture.needsUpdate=true
}

export function streams(scene?: WebGLRenderTarget) {
  const crop=visibility()
  const muscles=strain()
  const lumen=lumenField()
  const material = new ShaderMaterial({
    transparent:true, depthWrite:true, depthTest:true,
    defines:{LOWER_BODY:1},
    uniforms:{
      ...poseUniforms(),...muscles.uniforms,...lumen.uniforms,bloodField:{value:null},
      heart:{value:new Vector3()},breath:{value:0},airSites:{value:[new Vector3(),new Vector3()]},expansion:{value:1},
      follow:{value:new Vector2()},focus:{value:0},peripheral:{value:false},opacity:{value:1}, depthMap:{value:scene?.depthTexture}, tissues:{value:scene?.texture},
      chambers:{value:0}, range:{value:1}, span:{value:1}, reveal:{value:0},inAtlas:{value:!!scene},
    },
    vertexShader:`
      ${samplePalette}
      attribute float cardiacPort,pulmonaryPath,currentPhase,respiratory;
      attribute vec2 tracerInlet;
      uniform vec3 airSites[2];
      uniform float expansion;
      attribute vec2 tributaries;
      uniform vec2 follow;
      varying float keep,highlighted,tracked;
      varying vec2 regional;
      uniform vec3 heart;
      uniform float breath,focus;
      uniform bool peripheral;
      varying float sceneDepth;
      ${followChest}
      ${acinarMotion}
      ${stepShader}
      ${contraction}
      uniform vec3 origins[2];
      uniform vec4 deformation[2];
      varying vec4 data;
      flat varying float channel;
      varying vec3 mixture;
      varying vec3 n,rest;
      varying vec2 uvScreen;
      void main() {
        keep=cardiacPort;
        highlighted=0.;
        tracked=peripheral&&follow.x>=tributaries.x&&follow.x<=tributaries.y?follow.y:0.;
        rest=position*1000.;
        n = normalMatrix * normal;
        data=perfusion(currentAddress.x);
        channel=peripheral?tracerInlet.y:currentAddress.y;
        float turn=perfusion(currentAddress.y).y;
        mixture=mixtureAt(currentAddress.x).yzw;
        if(tracerInlet.x>=0.)mixture.yz=mixtureAt(tracerInlet.x).zw;
        if(peripheral&&channel>=0.)mixture.x=currentPhase;
        mixture.x-=turn;
        regional=vec2(currentPhase,turn);
        vec3 p=respiratory>0.?deformAirspace(position,airSites[int(respiratory)-1],heart,breath,expansion)
          :thorax(position,heart,breath);
        int side=p.x>0.?0:1;
        if(deformation[side].w<1.)p=shorten(p,origins[side],deformation[side].xyz,deformation[side].w);
        stepLeg(p,n);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        sceneDepth=.5+.5*gl_Position.z/gl_Position.w;
        if(focus>0.){
          if(pulmonaryPath!=0.){
            float following=focus*smoothstep(.38,1.52,data.w);
            highlighted=following*max(0.,pulmonaryPath);
            data.w*=mix(1.,pulmonaryPath>0.?1.72:.14,following);
          }
          if(peripheral){
            data.w=mix(data.w,min(.22,data.w),focus);
            data.w=mix(data.w,1.89,tracked);
          }
        }
        uvScreen = .5 + .5*gl_Position.xy/gl_Position.w;
      }`,
    fragmentShader:noise+sampleLumen+`
      flat varying float channel;
      varying float keep,highlighted,tracked;
      varying vec2 regional;
      uniform float opacity, range, span, reveal, chambers;
      varying float sceneDepth;
      uniform bool inAtlas;
      uniform sampler2D depthMap, tissues;
      varying vec2 uvScreen;
      varying vec4 data;
      varying vec3 mixture;
      varying vec3 n,rest;
      void main() {
        if(data.w<.001||(keep<0.&&chambers>.999))discard;
        float transmission=1.;
        float lens=0.;
        if (inAtlas) {
          float depth = texture2D(depthMap,uvScreen).x;
          float delta = max(0.,(sceneDepth-depth)*range);
          float kind = floor(texture2D(tissues,uvScreen).b*64.+.5);
          float density=kind==16.?124.:kind==25.?74.:kind==21.||kind==22.?20.:33.;
          vec2 offset=(uvScreen-.5)*vec2(textureSize(tissues,0));
          float aperture=1.-smoothstep(.14,.61,length(offset)/float(textureSize(tissues,0).y));
          lens=reveal*aperture*smoothstep(.91,1.45,data.w);
          float path=max(0.,delta-.001);
          float overlap=kind==19.||kind==20.?smoothstep(.001,.008,path):0.;
          float optical=mix(density,2.65,lens);
          transmission=exp(-optical*path)*(1.-overlap*mix(.83,.41,lens));
        }
        float separation=abs(sceneDepth-.5)*range;
        float focus=(1.-smoothstep(.096,.34,span))*(1.-smoothstep(.11*span+.002,.37*span+.006,separation));
        float wave=data.x;
        if(regional.x!=0.){
          float crest=.5+.5*cos(6.2831853*(regional.x*5.63-regional.y));
          float resolved=smoothstep(0.,.036,abs(regional.x));
          wave=mix(wave,crest*crest*crest*crest,.72*resolved);
        }
        float speed=20.*regional.x-2.*regional.y;
        float resolution=1.-smoothstep(.046,.42,fwidth(speed));
        float tracer=clamp(mixture.y,0.,1.);
        float local=1.-smoothstep(.10,.52,span);
        float grain=local>0.?fleck(rest*1.31)+.36*fleck(rest*5.1):0.;
        float close=1.-smoothstep(.009,.056,span);
        float boundary=0.;
        float textureHeight=.25*local*grain;
        if(close>0.){
          float cells=fleck(rest*9.6+.34*grain);
          boundary=1.-smoothstep(.01,.055,abs(cells-.52));
          textureHeight+=close*(.17*boundary+.22*fleck(rest*54.));
        }
        vec3 normal=gradient(normalize(n),textureHeight);
        float center=abs(normalize(n).z);
        float diffuse=.68+.32*dot(normal,normalize(vec3(-.62,.65,.71)));
        vec3 blood=mix(vec3(.11,.32,.58),vec3(.73,.108,.081),data.z);
        vec3 column=mix(vec3(.3,.041,.091),vec3(.63,.069,.056),data.z);
        blood=mix(blood,column,local*.86);
        vec3 gold=vec3(1.,.735,.312);
        vec3 purple=vec3(.71,.604,1.);
        vec3 dye=mix(gold,purple,mixture.z);
        float relay=focus*tracer;
        float passage=6.2831853*mixture.x;
        float streak=.5+.5*cos(passage+1.28*grain+.34*sin(2.*passage));
        streak=mix(.5,streak,1.-smoothstep(.21,.6,fwidth(mixture.x)));
        float depth=smoothstep(.10,.65,center)*(.38+.62*center);
        float chord=depth*(1.+lens*(1.26+.65*wave+.45*streak));
        float absorption=1.-pow(max(.0001,1.-tracer),chord);
        float intensity=.089+.077*wave+.129*streak*streak+.046*relay+lens*(.112+.166*streak*streak);
        vec3 plasma=mix(blood,vec3(.52,.079,.091),.36*highlighted);
        vec3 tint=mix(diffuse*plasma,dye*(.67+.33*diffuse),absorption*intensity);
        tint+=depth*(.052*wave+.023*streak)*mix(vec3(.83,.41,.33),dye,tracer);
        if(tracked>0.){
          float transit=.5+.5*cos(6.2831853*speed);
          float trail=pow(transit,7.)*smoothstep(.106,.63,center)*resolution;
          tint=mix(tint,dye,tracked*tracer*trail*.57);
        }
        vec2 parcels=suspended(range,channel);
        vec3 ink=mix(gold,purple,parcels.y);
        float core=1.-pow(1.-parcels.x,1.+lens*2.25);
        tint=mix(tint,ink*(1.+.13*core),depth*core*.96);
        float rim=pow(1.-center,1.64);
        vec3 lining=mix(vec3(.45,.173,.181),vec3(.79,.42,.36),.72*grain);
        float thickness=local*(.073+.6*rim+.054*boundary);
        thickness=mix(thickness,.054+.772*rim+.037*boundary,lens);
        tint=mix(tint,lining*diffuse,thickness);
        tint+=(.62*local+.17*lens)*highlight(normal)+(.081+.037*lens)*rim;
        tint*=1.+close*(.145*grain-.135+.058*boundary);
        float foreground=smoothstep(min(.021,.059*span),min(.083,.28*span),(.5-sceneDepth)*range);
        transmission*=1.-.93*foreground*reveal*(1.-smoothstep(.97,1.48,data.w));
        if(keep<0.)transmission*=1.-chambers;
        float followed=smoothstep(.97,1.47,data.w);
        float defocus=smoothstep(.038*span+.001,.24*span+.023,separation);
        float veil=reveal*(1.-followed)*(.19+.64*defocus);
        transmission*=1.-veil;
        tint=mix(tint,vec3(.154,.079,.107),.46*veil);
        float a=transmission*opacity*min(1.34,data.w)*(.51+.12*wave+.19*tracer+.12*local+.14*rim+.09*tracked+lens*(.163+.196*absorption));
        if(a<.012)discard;
        gl_FragColor=vec4(tint,min(.95,a));
      }`,
  })
  Object.assign(material.defaultAttributeValues,{joints:[0,0,0,0],relief:[0],respiratory:[0],cardiacPort:[1],pulmonaryPath:[0],currentPhase:[0],tributaries:[0,0],tracerInlet:[-1,-1]})
  const secondary=new ShaderMaterial({
    defines:material.defines,vertexShader:material.vertexShader,fragmentShader:material.fragmentShader,
    transparent:true,uniforms:{...material.uniforms,peripheral:{value:true}},
  })
  secondary.defaultAttributeValues=material.defaultAttributeValues
  let active:{network:VascularModel,sample:Vitals,stance?:Posture,source?:Concentrations}|undefined
  function draw(renderer: WebGLRenderer, camera: OrthographicCamera, network: VascularModel,
    tick: number, strength: number, selected: number | null = null, source?:Concentrations,
    target: WebGLRenderTarget | null = null,sample:Vitals=vitals(tick),stance?:Posture,chambers=0,region?:Territory,light?:Float32Array,reveal=0,follow?:{patch:number,weight:number},load?:number|null) {
    active=strength>0?{network,sample,stance,source}:undefined
    if(!active)return
    muscles.update(network.muscles,sample,load)
    applyPose(material,stance)
    perfuse(network,tick,selected,source,sample,region,light)
    lumen.update(renderer,camera,target,network,sample,source,muscles.move,stance,light)
    material.uniforms.bloodField.value=network.texture
    material.uniforms.heart.value.copy(cardiacOrigin(network))
    material.uniforms.breath.value=scene?sample.lung.breath:0
    material.uniforms.expansion.value=scene?expansion(sample):1
    for(const [i,site]of network.airSites.entries())material.uniforms.airSites.value[i].copy(site)
    material.uniforms.chambers.value=chambers
    material.uniforms.reveal.value=reveal
    const id=follow&&network.arbor?.order[follow.patch]
    material.uniforms.follow.value.set(id??0,id?follow!.weight:0)
    material.uniforms.span.value=camera.top-camera.bottom
    material.uniforms.opacity.value = strength
    material.uniforms.range.value = camera.far-camera.near
    const was = renderer.autoClear
    renderer.autoClear = false
    renderer.setRenderTarget(target)
    material.uniforms.focus.value=light?Math.min(1,Math.max(1,...light)-1):0
    network.fluid.material = material
    try {
      const clip=!stance&&!load&&!sample.stride&&material.uniforms.span.value<1.26
      const margin=chestMargin(material.uniforms.breath.value)+.00346*Math.abs(material.uniforms.expansion.value-1)
      if(clip){
        crop.frame(camera)
        crop.clip(network.fluid,margin)
      }
      for(const part of network.arbor?.flows??[]){
        part.material=secondary
        part.visible=!clip||crop.includes(part,margin)
        if(clip&&part.visible)crop.clip(part,margin)
      }
      for(const bed of network.arbor?.beds??[])bed.mesh.material=secondary
      renderer.render(network.fluid,camera)
    } finally { crop.restore(); renderer.setRenderTarget(null); renderer.autoClear=was }
  }

  const ray = new Raycaster()
  function hit(p:Point,camera:OrthographicCamera,canvas:HTMLCanvasElement,atlas:Anatomy){
    if(!active||active.network!==atlas.vessels)return
    ray.setFromCamera(new Vector2(2*p.x/canvas.clientWidth,-2*p.y/canvas.clientHeight),camera)
    const {network,sample,source,stance}=active
    const slack=Math.min(.0035,4*(camera.top-camera.bottom)/canvas.clientHeight)
    const match=probe(ray.ray,network,atlas.parts,scene?sample.lung.breath:0,stance,slack,scene?expansion(sample):1,muscles.move)
    if(match?.route!=null){
      const summary=reading(network,match.route,sample,source,match)
      match.label=match.label?match.label+' · Region '+summary:summary
    }
    return match
  }
  return { draw, hit, material, dispose() { active=undefined; lumen.dispose(); secondary.dispose(); material.dispose() } }
}
