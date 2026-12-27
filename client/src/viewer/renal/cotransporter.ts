import { SphereGeometry,Vector3,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import record from '../../../../data/parameters/nkcc2.json' with {type:'json'}
import { fraction,particles } from '../flow/particles.ts'
import { angstrom } from '../micro/apical.ts'
import { bilayer } from '../micro/bilayer.ts'
import { localCamera,type Mount } from '../micro/registration.ts'
import { slide } from '../micro/slide.ts'
import type { CarrierMount } from './carrier.ts'

export function nkcc2() {
  const {atoms,scale,ids}=record
  const radius=[1.7,1.55,1.52,1.8]
  const points=Array.from({length:atoms.length/4},(_,i)=>{
    const p=new Vector3().fromArray(atoms,i*4).multiplyScalar(scale)
    const type=atoms[i*4+3]
    return {p,r:radius[type],type}
  })
  const shell=points.filter(({p})=>Math.abs(p.y)<25)
  function occupied(x:number,z:number){
    return shell.some(({p,r})=>(x-p.x)**2+(z-p.z)**2<(3.7+r)**2)
  }
  return {points,ids,occupied}
}

export function luminalIons(seconds:number,index:number){
  const t=fraction(seconds*.226+index*.25)
  const phase=2*Math.PI*t
  const x=244*(t-.5)+2*Math.sin(phase*5)
  const y=40+17*Math.exp(-.00091*(x+4)**2)+2.29*Math.cos(phase*3+index)
  const z=12+9*Math.sin(phase*2+index)+1.7*Math.cos(phase*7)
  return {x,y,z}
}

export function cotransporter(){
  const s=slide(0x160f20,true,.534)
  const lens=localCamera(angstrom,true)
  const molecule=nkcc2()
  const update=bilayer(s,molecule)
  const skin=s.membrane(0xffffff,.087,1,1.34,{
    color:`
      float rimLight=1.-smoothstep(7.,29.,abs(P.y));
      color*=.73+.28*light+.143*b;
      color+=rimLight*vec3(.016,.061,.073)+.107*hue;
    `,
  })
  const colors=[0x5b98a6,0x7b8cc5,0xc75f67,0xe5aa52]
  const protein=s.group(molecule.points.length,skin,new SphereGeometry(1,12,9))
  for(const {p,r,type} of molecule.points)protein.add(p.x,p.y,p.z,r,r,r,0,0,0,colors[type])
  const ions=s.group(16,s.membrane(0xffffff,.017,1,1,{
    color:'color+=.38*hue+vec3(.12,.101,.18)*gleam;',
  }),new SphereGeometry(1,16,13))
  const marker=particles(1,false)
  s.scene.add(marker.points)
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,mount:Mount,region:CarrierMount,seconds:number){
    const {camera,distance,span}=lens.align(mount.camera,region,mount.motion)
    update(span)
    ions.reset()
    for(let k=0;k<4;k++){
      const {x,y,z}=luminalIons(seconds,k)
      ions.add(x-4,y,z,1.62,1.62,1.62,0,0,0,0x6ce1ff)
      ions.add(x+4,y,z,2.07,2.07,2.07,0,0,0,0xab91ff)
      for(const sign of [-1,1])ions.add(x,y+4.61*sign,z+2.22*sign,2.26,2.26,2.26,0,0,0,0x78edb1)
    }
    marker.begin(renderer.domElement.height,renderer.getPixelRatio(),7.5,38)
    marker.add(region.marker,.048*span,region.strength)
    marker.end()
    s.mounted(renderer,out,camera,distance-.38*span,span)
  }
  return {scene:s.scene,camera:s.camera,draw,dispose(){marker.dispose();s.dispose()}}
}
