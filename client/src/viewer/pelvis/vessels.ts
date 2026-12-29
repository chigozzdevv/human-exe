import {
  Float32BufferAttribute,Mesh,Scene,ShaderMaterial,
  type OrthographicCamera,type WebGLRenderer,type WebGLRenderTarget,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Body } from '#player'
import { passed } from '../../simulation/perfusion.ts'
import type { Vitals } from '../../simulation/vitals.ts'
import { bedNames,resolveBed,type Site } from './exchange.ts'
import { taper } from '../flow/taper.ts'
import type { Territory } from '../flow/streams.ts'
import { noise } from '../texture.ts'

function build(s:Site,screen:WebGLRenderTarget) {
  const pieces=s.links.map(link=>{
    const {path,radius,arrival,duration,a,b}=link
    const n=path.points.length===3?7:12
    const geometry=taper(path,()=>radius,n,7)
    const signals=new Float32BufferAttribute(new Float32Array(3*geometry.attributes.position.count),3)
    for(let i=0;i<=n;i++){
      const t=i/n
      const depth=(1-t)*s.p[a]+t*s.p[b]
      for(let j=0;j<7;j++)signals.setXYZ(i*7+j,depth,arrival+t*duration,Math.pow(link.flow,.28))
    }
    geometry.setAttribute('stream',signals)
    return geometry
  })
  const geometry=mergeGeometries(pieces)
  for(const part of pieces)part.dispose()
  const material=new ShaderMaterial({
    uniforms:{
      incoming:{value:0},converted:{value:0},time:{value:0},strength:{value:0},
      depthMap:{value:screen.depthTexture},distanceScale:{value:0},
    },
    transparent:true,depthTest:true,depthWrite:true,
    vertexShader:`
      attribute vec3 stream;
      varying vec3 v,n,s;
      varying vec2 uvDepth;
      void main(){
        n=normalMatrix*normal;
        v=position*1000.;
        s=stream;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        uvDepth=.5+.5*gl_Position.xy/gl_Position.w;
      }`,
    fragmentShader:noise+`
      uniform sampler2D depthMap;
      uniform float time,strength,distanceScale,incoming,converted;
      varying vec3 v,n,s;
      varying vec2 uvDepth;
      void main(){
        float depth=max(0.,gl_FragCoord.z-texture2D(depthMap,uvDepth).x)*distanceScale;
        float transmittance=.21+.79*exp(-depth*56.);
        float load=incoming+converted;
        vec3 dye=mix(vec3(1.,.61,.047),vec3(.56,.38,1.),converted/max(.0001,load));
        float phase=(time-s.y)*2.;
        float edge=fract(phase)-.5;
        float pulse=exp(-42.*edge*edge)*(1.-smoothstep(.03,.35,fwidth(phase)));
        vec3 flow=mix(vec3(.185,.129,.203),vec3(.576,.054,.04),s.x);
        vec3 normal=gradient(normalize(n),.23*fleck(7.*v));
        float light=.72+.34*dot(normal,vec3(-.57,.61,.55));
        flow*=light;
        flow+=.44*highlight(normal);
        flow+=pulse*(.1+s.z*.13)*vec3(1.,.54,.39);
        flow=mix(flow,dye,(1.-exp(-1.8*load))*(.18+.54*pulse));
        gl_FragColor=vec4(flow,transmittance*strength*(.54+.25*s.z+.14*pulse));
      }`,
  })
  return new Mesh(geometry,material)
}

export function localPerfusion(body:Body,screen:WebGLRenderTarget) {
  const scene=new Scene()
  const vessels=bedNames(body).map(from=>{
    const site=resolveBed(body,from)
    const mesh=build(site,screen)
    scene.add(mesh)
    return {mesh,site}
  })
  function draw(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null,
    sample:Vitals,region:Territory,strength:number,levels?:Float32Array,products?:Float32Array) {
    for(const {mesh,site}of vessels){
      mesh.visible=(site.organ==='bladder')===(region==='urinary')
      if(!mesh.visible)continue
      const u=mesh.material.uniforms
      u.distanceScale.value=camera.far-camera.near
      u.strength.value=strength
      u.time.value=(passed(site.branch,sample)/site.ml)%1
      u.incoming.value=levels?.[site.branch.index]??0
      u.converted.value=products?.[site.branch.index]??0
    }
    const clear=renderer.autoClear
    renderer.autoClear=false
    renderer.setRenderTarget(out)
    try {renderer.render(scene,camera)}
    finally {renderer.autoClear=clear;renderer.setRenderTarget(null)}
  }
  function dispose() {
    for(const {mesh}of vessels){
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
  return {body,scene,draw,dispose}
}
