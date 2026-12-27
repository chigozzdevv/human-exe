import { SphereGeometry,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js'
import type { Frame } from '#player'
import coordinates from '../../../../data/parameters/channel.json' with {type:'json'}
import { ease } from '../atlas/journey.ts'
import { scatter,seed } from '../flow/particles.ts'
import { point,slide } from './slide.ts'

const pigment=[0x4ca9ae,0x4295a8,0xaa849b,0x7f90bc,0x999a70]
export function channel() {
  const s=slide(0x0c1523)
  for(const [i,chain] of coordinates.subunits.entries()){
    const strand=s.membrane(pigment[i],.13,1,.57)
    for(const path of chain){
      const v=path.map(x=>point(...x))
      s.line(v,1.37,strand,3*(path.length-1),8)
    }
  }
  const coating=s.membrane(0xd69a66,.32,.53,.38)
  const beads=s.group(2900,s.membrane(0xd9966d,.21),new SphereGeometry(1,9,7))
  const tails=s.group(5750,s.membrane(0xa55e56,.092),new SphereGeometry(1,6,5))
  const ripple=(x:number,z:number)=>.52*Math.sin(.14*x+z*.11)+.62*Math.cos(.17*z-.07*x)
  for(const side of [-1,1]){
    const face=new ParametricGeometry((u,v,p)=>{
      const angle=2*Math.PI*u,r=34+v*155
      const x=r*Math.cos(angle),z=r*Math.sin(angle)
      p.set(x,side*14.8+ripple(x,z),z)
    },102,40)
    s.put(face,coating)
    for(let i=0;i<1250;i++){
      const a=2*Math.PI*seed(i),r=Math.sqrt(34**2+i*16.21)
      const x=Math.cos(a)*r,z=Math.sin(a)*r
      const y=side*(15.43+.84*scatter(i))+ripple(x,z)
      beads.add(x,y,z,3.63,2.74,3.46,a*.13,0,a)
      for(const j of [-1,1]){
        const tilt=.16*scatter(i+j)-.08
        tails.add(x+j*1.45,y-7.96*side,z,1.16,7.91,1.26,-tilt,a,tilt)
      }
    }
  }
  const ligand=s.group(20,s.membrane(0xffffff,.06))
  for(const atoms of coordinates.bound)for(const [i,[x,y,z]] of atoms.entries()) {
    const col=i===0?0x6790ff:i===3||i===5?0xf3523d:0x5cffe0
    ligand.add(x,y,z,1.41,1.41,1.41,0,0,0,col)
  }
  const center=point(0,24,0)
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,phase:number){
    const t=ease(phase,.01,.56)*(1-ease(phase,.76,1))
    center.set(-12.6*t,23+28*t,22*t)
    s.render(renderer,out,frame,center,162*.248**t,-.72+.67*phase,.16+.23*t)
  }
  return {scene:s.scene,camera:s.camera,draw,dispose:s.dispose}
}
