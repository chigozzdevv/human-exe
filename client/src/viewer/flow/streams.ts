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
import { pathsByBody, parcel, oxygenation, passed, allocation } from '../../simulation/perfusion.ts'
import { vitals, type Vitals } from '../../simulation/vitals.ts'
import type { VascularModel } from './routes.ts'
import type { Anatomy } from '../atlas/assets.ts'
import { probe,reading } from './pick.ts'
import type { Point } from '../gestures.ts'

function packets(loops: typeof pathsByBody.female) {
  return loops.flatMap((loop,i) => {
    const count = Math.max(1,Math.round(loop.flow * loop.seconds / (60 * 13)))
    return Array.from({length:count},(_,j)=>({ loop, offset:loop.seconds*(j+(i*.618)%1)/count }))
  })
}

export const distribution = { female:packets(pathsByBody.female), male:packets(pathsByBody.male) }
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

export function perfuse(model: VascularModel, tick: number, selected: number | null, levels?: Float32Array, products?:Float32Array,sample:Vitals=vitals(tick),region?:Territory,light?:Float32Array) {
  const { branches, pulses, signal, offsets } = model
  for(const row of pulses)row.fill(0)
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
    const gold = levels ? 1-Math.exp(-2.8*levels[index]) : 0
    const violet=products?1-Math.exp(-2.8*products[index]):0
    const branch=branches[index]
    const turns=passed(branch,sample)*60/branch.flow
    signal.setXY(index,violet,turns-Math.floor(turns))
    const finer=region&&/(?:Vesical|Gonad|Pelvic)$/.test(branches[index].from)
    const emphasis=light?.[index]??(region?(territory[region].has(index)&&!finer?1.36:0):selected==null?1:index===selected?1.7:.22)
    const row = pulses[index]
    for (let j=0;j<row.length;j++) {
      const wave = 1-Math.exp(-1.8*row[j])
      const red = oxygenation(branches[index],j/(row.length-1),sample)
      signal.setXYZW(offsets[index]+j,wave,gold,red,emphasis)
    }
  }
  for(const [parent,start]of model.exchange){
    const startAt=model.muscles.some(u=>u.bed.index===parent)?exchangeStart:.417
    const row=pulses[parent]
    const b=branches[parent]
    const emphasis=light?.[parent]??(region?(region==='urinary'&&territory.urinary.has(parent)?1.36:0):
      selected==null?.79:parent===selected?1.51:.15)
    const gold=levels?1-Math.exp(-2.8*levels[parent]):0
    for(let k=0;k<=steps;k++){
      const t=k/steps
      const wave=1-Math.exp(-1.8*row[Math.round((row.length-1)*t)])
      const red=oxygenation(b,Math.max(0,Math.min(1,(t-startAt)/(1-2*startAt))),sample)
      signal.setXYZW(start+k,wave,gold,red,emphasis)
    }
  }
  model.texture.needsUpdate=true
}

export function streams(scene?: WebGLRenderTarget) {
  const crop=visibility()
  const muscles=strain()
  const material = new ShaderMaterial({
    transparent:true, depthWrite:true, depthTest:true,
    defines:{LOWER_BODY:1},
    uniforms:{
      ...poseUniforms(),...muscles.uniforms,bloodField:{value:null},
      heart:{value:new Vector3()},breath:{value:0},airSites:{value:[new Vector3(),new Vector3()]},expansion:{value:1},
      follow:{value:new Vector2()},focus:{value:0},selectivity:{value:0},peripheral:{value:false},opacity:{value:1}, depthMap:{value:scene?.depthTexture}, tissues:{value:scene?.texture},
      chambers:{value:0}, range:{value:1}, span:{value:1}, reveal:{value:0},inAtlas:{value:!!scene},
    },
    vertexShader:`
      ${samplePalette}
      attribute float cardiacPort,pulmonaryPath,currentPhase,respiratory;
      uniform vec3 airSites[2];
      uniform float expansion;
      attribute vec2 tributaries;
      uniform vec2 follow;
      varying float keep,highlighted,tracked;
      varying vec2 regional;
      uniform vec3 heart;
      uniform float breath,focus,selectivity;
      uniform bool peripheral;
      varying float sceneDepth;
      ${followChest}
      ${acinarMotion}
      ${stepShader}
      ${contraction}
      uniform vec3 origins[2];
      uniform vec4 deformation[2];
      varying vec4 data;
      varying float converted;
      varying vec3 n,rest;
      varying vec2 uvScreen;
      void main() {
        keep=cardiacPort;
        highlighted=0.;
        tracked=peripheral&&follow.x>=tributaries.x&&follow.x<=tributaries.y?follow.y:0.;
        rest=position*1000.;
        n = normalMatrix * normal;
        data=perfusion(currentAddress.x);
        vec2 upstream=perfusion(currentAddress.y).xy;
        converted=upstream.x;
        regional=vec2(currentPhase,upstream.y);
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
          float nearRoute=smoothstep(.87,1.58,data.w);
          gl_Position.z=mix(gl_Position.z,.44*gl_Position.z+.54*(1.-2.*nearRoute)*gl_Position.w,focus);
        }
        if(selectivity>0.){
          float nearRoute=smoothstep(.14,.79,data.w);
          gl_Position.z=mix(gl_Position.z,.32*gl_Position.z+.61*(1.-2.*nearRoute)*gl_Position.w,selectivity);
        }
        uvScreen = .5 + .5*gl_Position.xy/gl_Position.w;
      }`,
    fragmentShader:noise+`
      varying float keep,highlighted,tracked;
      varying vec2 regional;
      uniform float opacity, range, span, reveal, chambers;
      varying float sceneDepth;
      uniform bool inAtlas;
      uniform sampler2D depthMap, tissues;
      varying vec2 uvScreen;
      varying vec4 data;
      varying float converted;
      varying vec3 n,rest;
      void main() {
        if(data.w<.001||(keep<0.&&chambers>.999))discard;
        float transmission=1.;
        if (inAtlas) {
          float depth = texture2D(depthMap,uvScreen).x;
          float delta = max(0.,(sceneDepth-depth)*range);
          float kind = floor(texture2D(tissues,uvScreen).b*64.+.5);
          float low = kind==16. ? .055 : kind==21. || kind==22. ? .43 : .23;
          transmission = mix(1.,low,smoothstep(.004,.045,delta));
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
        float mass=data.y+converted;
        float tracer=1.-pow(max(0.,1.-min(1.,mass)),2.6);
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
        float center=abs(normal.z);
        float diffuse=.68+.32*dot(normal,normalize(vec3(-.62,.65,.71)));
        vec3 blood=mix(vec3(.11,.32,.58),vec3(.73,.108,.081),data.z);
        blood=mix(blood,vec3(.46,.055,.083),local*.73);
        vec3 gold=vec3(.99,.54,.079);
        vec3 purple=vec3(.63,.42,.94);
        vec3 dye=mix(gold,purple,converted/max(.0001,mass));
        float relay=focus*tracer;
        transmission=mix(transmission,1.,relay);
        float intensity=mix(.53,.19,local)+wave*mix(.14,.22,local)+.14*relay;
        vec3 tint=diffuse*mix(blood,dye,tracer*intensity*center);
        tint=mix(tint,vec3(.78,.27,.176)*diffuse+.13+center*dye*tracer*.36,highlighted);
        tint+=wave*(.07+.28*center)*mix(vec3(.67,.49,.49),dye,tracer);
        if(tracked>0.){
          float transit=.5+.5*cos(6.2831853*speed);
          float trail=pow(transit,7.)*smoothstep(.106,.63,center)*resolution;
          vec3 plasma=mix(vec3(.34,.15,.36),vec3(.63,.086,.07),data.z);
          vec3 field=plasma*(.6+.73*diffuse)*(.66+.41*center);
          field=mix(field,dye,(.086+.724*trail)*tracer);
          field+=vec3(.279,.149,.025)*tracer*trail*trail;
          tint=mix(tint,field+.062*vec3(1.,.61,.54)*trail,tracked);
        }
        tint+=.65*local*highlight(normal)+.08*pow(1.-center,2.);
        tint*=1.+close*(.19*grain-.16+.09*boundary);
        float foreground=smoothstep(min(.021,.059*span),min(.083,.28*span),(.5-sceneDepth)*range);
        transmission*=1.-.93*foreground*reveal;
        if(keep<0.)transmission*=1.-chambers;
        transmission=mix(transmission,1.,max(highlighted,tracked));
        float a=transmission*opacity*data.w*(.26+.34*wave+.31*tracer+.18*local+.24*relay+.14*tracked);
        gl_FragColor=vec4(tint,min(.95,a));
      }`,
  })
  Object.assign(material.defaultAttributeValues,{joints:[0,0,0,0],relief:[0],respiratory:[0],cardiacPort:[1],pulmonaryPath:[0],currentPhase:[0],tributaries:[0,0]})
  const secondary=new ShaderMaterial({
    defines:material.defines,vertexShader:material.vertexShader,fragmentShader:material.fragmentShader,
    transparent:true,uniforms:{...material.uniforms,peripheral:{value:true}},
  })
  secondary.defaultAttributeValues=material.defaultAttributeValues
  let active:{network:VascularModel,sample:Vitals,stance?:Posture,levels?:Float32Array}|undefined
  function draw(renderer: WebGLRenderer, camera: OrthographicCamera, network: VascularModel,
    tick: number, strength: number, selected: number | null = null, levels?: Float32Array,
    target: WebGLRenderTarget | null = null, products?:Float32Array,sample:Vitals=vitals(tick),stance?:Posture,chambers=0,region?:Territory,light?:Float32Array,reveal=0,follow?:{patch:number,weight:number},load?:number|null) {
    active=strength>0?{network,sample,stance,levels}:undefined
    if(!active)return
    muscles.update(network.muscles,sample,load)
    applyPose(material,stance)
    perfuse(network,tick,selected,levels,products,sample,region,light)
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
    material.uniforms.selectivity.value=light&&material.uniforms.focus.value===0?1-Math.min(1,...light):0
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
      renderer.render(network.fluid,camera)
    } finally { crop.restore(); renderer.setRenderTarget(null); renderer.autoClear=was }
  }

  const ray = new Raycaster()
  function hit(p:Point,camera:OrthographicCamera,canvas:HTMLCanvasElement,atlas:Anatomy){
    if(!active||active.network!==atlas.vessels)return
    ray.setFromCamera(new Vector2(2*p.x/canvas.clientWidth,-2*p.y/canvas.clientHeight),camera)
    const {network,sample,levels,stance}=active
    const slack=Math.min(.0035,4*(camera.top-camera.bottom)/canvas.clientHeight)
    const match=probe(ray.ray,network,atlas.parts,scene?sample.lung.breath:0,stance,slack,scene?expansion(sample):1,muscles.move)
    if(match?.route!=null){
      const summary=reading(network,match.route,sample,levels)
      match.label=match.label?match.label+' · Region '+summary:summary
    }
    return match
  }
  return { draw, hit, material, dispose() { active=undefined; secondary.dispose(); material.dispose() } }
}
