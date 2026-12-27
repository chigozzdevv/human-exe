import { IcosahedronGeometry,SphereGeometry,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import { ease } from '../atlas/journey.ts'
import { particles } from '../flow/particles.ts'
import { localCamera,type Mount } from '../micro/registration.ts'
import { slide } from '../micro/slide.ts'
import type { PumpMount } from './apical.ts'
import { angstrom } from '../micro/apical.ts'
import { bilayer } from '../micro/bilayer.ts'
import { protein } from './protein.ts'

export function protonPump(){
  const s=slide(0x180b18,true,.64)
  const lens=localCamera(angstrom,true)
  const molecule=protein()
  const tissue=bilayer(s,molecule)
  const shader=s.membrane(0xffffff,.124,1,1.59,{
    common:'uniform vec3 target;uniform float reveal;',
    fragment:`
      vec3 v=P-target;
      float focus=smoothstep(0.,1.,reveal);
      float cut=length(v.xy)-.32*(v.z-3.1);
      if(v.z>2.97&&cut<focus*49.-40.)discard;

    `,
    color:`
      float here=1.-smoothstep(3.,18.,length(v));
      color*=.56+.37*b+.36*here*focus;
      if(v.z>2.97)color*=.49+.51*smoothstep(-40.,-36.,cut-focus*49.);
      color+=vec3(.11,.073,.028)*here*focus;
    `,
  })
  const reveal=shader.uniforms.reveal={value:0}
  shader.uniforms.target={value:molecule.site}
  const near=s.group(2600,shader,new SphereGeometry(1,13,11))
  const far=s.group(molecule.points.length,shader,new IcosahedronGeometry(1,1))
  const sulfur=s.group(6,s.membrane(0xffffff,.093,1,.84,{
    color:'color+=vec3(.245,.086,.012);',
  }),new SphereGeometry(1,25,18))
  for(const {p,type,r,beta,cys} of molecule.points){
    const close=p.distanceToSquared(molecule.site)<15**2
    const tint=cys?(type===3?0xffcb49:0xf59c47):type===2?0xc04a4c:type===1?0x5986b3:
      type===3?0xd9a343:beta?0xcf9586:0x78aab0
    const group=cys?sulfur:close?near:far
    group.add(p.x,p.y,p.z,r,r,r,0,0,0,tint)
  }
  const beacon=particles(1,false)
  s.scene.add(beacon.points)
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,clock:number,
    availability:number,mount:Mount,target:PumpMount){
    const {camera,distance,span}=lens.align(mount.camera,target,mount.motion)
    reveal.value=ease(target.phase,.11,.81)
    tissue(span)
    beacon.begin(renderer.domElement.height,renderer.getPixelRatio(),3.6,115)
    const inhibited=1-availability
    beacon.add(molecule.site,8.1,inhibited*(.59+.13*Math.cos(6.28*clock))*ease(target.phase,.1,.94))
    beacon.end()
    s.mounted(renderer,out,camera,distance-.38*span,span)
  }
  return {scene:s.scene,camera:s.camera,draw,dispose(){beacon.dispose();s.dispose()}}
}
