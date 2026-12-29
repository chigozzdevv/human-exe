import {
  Color, Mesh, Scene, ShaderMaterial,Vector3,
  type OrthographicCamera,type WebGLRenderer,type WebGLRenderTarget,
} from 'three'
import type { Node } from './fit.ts'
import { ease } from '../atlas/journey.ts'
import { projectTissue,type RespiratoryPose } from '../heart/motion.ts'
import { noise } from '../texture.ts'
import { taper } from '../flow/taper.ts'
import { fraction,particles,scatter,seed } from '../flow/particles.ts'

import { collection,feederRadius } from './entry.ts'

export { decodeNode } from './fit.ts'

const outletRadius=(t:number)=>.00051+.00066*t
const ductRadius=(t:number)=>.00124+.00185*Math.exp(-(((t-.028)/.03)**2))+.00013*Math.cos(87*t)

export function channels({tap,discharge,duct}:Node){
  return {
    afferent:collection(tap).applyMatrix4(tap.world),
    efferent:taper(discharge,outletRadius,59,13),
    duct:taper(duct,ductRadius,324,21),
  }
}

export function lymphatic(node:Node,pose:RespiratoryPose){
  const scene=new Scene()
  const tint={value:0}
  const focus={value:1}
  const dots=particles(660,true,[[1,.91,.63],[.46,.59,1]],pose,true)
  const group:Mesh[]=[]
  const {layers,feeder,discharge,duct,plexus}=node
  function attach(geometry:Mesh['geometry'],pigment:number,opacity:number,order:number,lining=false){
    const material=new ShaderMaterial({
      transparent:true,depthWrite:false,
      uniforms:{...pose.uniforms,shade:{value:new Color(pigment)},amount:{value:opacity},tint,focus,lining:{value:Number(lining)}},
      vertexShader:`${projectTissue}
        varying vec3 N,q;
        void main(){
          N=normalMatrix*normal;
          q=position*2950.;
          gl_Position=projectTissue(position);
        }`,
      fragmentShader:`
        varying vec3 N,q;
        uniform float amount,tint,focus,lining;
        uniform vec3 shade;
        `+noise+`
        void main(){
          float fibre=fleck(q)+.4*fleck(q*4.);
          vec3 n=gradient(normalize(N),.64*fibre);
          float light=.51+.48*dot(n,normalize(vec3(-.41,.54,.62)));
          float edge=pow(1.-abs(n.z),2.45);
          vec3 c=shade*(.32+.78*light+.28*fibre)+vec3(.54,.63,.51)*(highlight(n)+.37*edge);
          float alpha=amount+edge*.39;
          gl_FragColor=vec4(c,tint*min(alpha,1.)*(1.-.74*lining*focus*(1.-edge)));
          #include <colorspace_fragment>
        }`,
    })
    const mesh=new Mesh(geometry,material)
    mesh.renderOrder=order
    scene.add(mesh)
    group.push(mesh)
  }
  attach(layers.get('capsule_of_lymph_node')!,0xc2ce95,.61,5,true)
  attach(layers.get('paracortex')!,0xb48580,.47,3,true)
  attach(layers.get('follicles')!,0xe6ab96,.86,2)
  attach(layers.get('medulla_of_lymph_node')!,0xc97564,.64,1)
  attach(layers.get('blood_vasculature')!,0xb83748,.7,3)
  attach(layers.get('afferent_lymphatic_vessel')!,0x80c998,.76,4)
  attach(layers.get('efferent_lymph_node')!,0x80c998,.76,4)
  for(const channel of plexus)attach(taper(channel,()=>.00019),0xc2ee99,.5,4)
  const path=channels(node)
  attach(path.afferent,0x82cb9c,.88,1)
  attach(path.efferent,0x8fcb92,.9,1)
  attach(path.duct,0x89d8ad,.8,1)
  scene.add(dots.points)
  const p=new Vector3()
  function draw(renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null,weight:number,clock:number,rate:number) {
    tint.value=weight
    focus.value=1-ease(camera.top-camera.bottom,.017,.071)
    dots.begin(renderer.domElement.height,renderer.getPixelRatio(),2.3,13,weight)
    const k=Math.sqrt(rate)
    for(let i=0;i<528;i++){
      const u=fraction(seed(i)+clock*.191)
      const r=scatter(i)
      if(u<.192)feeder.getPointAt(u/.192,p)
      else if(u<.394)plexus[i%3].getPointAt((u-.192)/.202,p)
      else if(u<.529)discharge.getPointAt((u-.394)/.135,p)
      else if(u<.953)duct.getPointAt((u-.529)/.424,p)
      else node.vein.sample((u-.953)*8.2,p)
      const size=u<.192?feederRadius(u/.192):u<.394?.00017:u<.529?outletRadius((u-.394)/.135):
        u<.953?ductRadius((u-.529)/.424):.00128
      p.x+=size*.31*Math.sin(i*3)
      p.z+=size*.34*Math.cos(i*3)
      dots.add(p,size*(.41+.39*r),k*(.58+.39*r)*ease(u,0,.05)*(1-ease(u,.98,1)),ease(u,.93,.972))
    }
    dots.end()
    const clear=renderer.autoClear
    renderer.autoClear=false
    renderer.setRenderTarget(out)
    try{renderer.clearDepth();renderer.render(scene,camera)}
    finally{renderer.autoClear=clear;renderer.setRenderTarget(null)}
  }
  return {node,draw,dispose(){
    for(const mesh of group) {
      if(!Array.from(layers.values()).includes(mesh.geometry))mesh.geometry.dispose()
      for(const m of [mesh.material].flat())m.dispose()
    }
    dots.dispose()
    node.dispose()
  }}
}
