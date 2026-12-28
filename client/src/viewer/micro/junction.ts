import { SphereGeometry,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js'
import type { Frame } from '#player'
import type { Medicine } from '../../simulation/medicine/index.ts'
import { ease } from '../atlas/journey.ts'
import { fraction,particles,scatter,seed } from '../flow/particles.ts'
import { point,slide } from './slide.ts'

export function transmission(block:number){
  if(!(block>=0&&block<=1))throw RangeError('Outside block scale')
  return 1-block
}

function profile(x:number,z:number) {
  return .32*Math.sin(x*.5+z*.18)+.24*Math.cos(x*.79-.42*z)
}

export function junction() {
  const s=slide(0x151229)
  const nerve=s.membrane(0x659498,.73,.51,1.72)
  const fibre=s.membrane(0xb25e57,.79,1,2.14)
  const edge=s.membrane(0xd5896e,.56,1,1.13)
  const gaps=(x:number,z:number)=>2.87*Math.sin(.973*x+.094*Math.sin(z*1.4)+z*.087)**18
  const plate=(x:number,z:number)=>-.87+profile(x,z)-gaps(x,z)
  const axon=(x:number,z:number)=>1.4+profile(x,z)+.018*x*x+.04*z*z
  s.put(new ParametricGeometry((u,v,p)=>{
    const x=(u-.5)*47,z=(v-1)*18
    p.set(x,plate(x,z),z)
  },468,43),edge)
  s.put(new ParametricGeometry((u,v,p)=>{
    const x=(u-.5)*47
    p.set(x,plate(x,0)*(1-v)-14*v,-1.13*v)
  },468,7),fibre)
  s.put(new ParametricGeometry((u,v,p)=>{
    const x=(u-.5)*47,z=(v-.79)*24
    p.set(x,axon(x,z),z)
  },154,36),nerve)
  const body=s.group(40,s.membrane(0x446580,.62,1,1.33))
  const bundle=s.group(180,s.membrane(0xa74a56,.49),new SphereGeometry(1,12,9))
  const vesicles=s.group(270,s.membrane(0x84c2c5,.39,.69),new SphereGeometry(1,14,10))
  const filling=s.group(1400,s.membrane(0xa6efe6,.07,1,1.47),new SphereGeometry(1,6,6))
  const cristae=s.group(220,s.membrane(0xc36c48,.28))
  const organelles=s.group(35,s.membrane(0xd68e5b,.39,.71))
  for(let i=0;i<34;i++) {
    const x=46*(seed(i)-.5),z=-11-6*scatter(i)
    body.add(x,4+10*scatter(i+13),z,4,6,5,0,i,.14)
  }
  for(let i=0;i<157;i++){
    const x=56*(seed(i)-.5)
    bundle.add(x,-9-6.9*scatter(i+3),.2-9.7*scatter(i+5),6,.41,.6,.16,.08,.013*i)
  }
  for(let i=0;i<208;i++){
    const x=29*(seed(i)-.5),z=1-9*scatter(i+11)
    const r=.27+.27*scatter(i+66),y=axon(x,z)+r+5.92*scatter(i+7)**2
    vesicles.add(x,y,z,r,r,r)
    for(let j=0;j<5;j++){
      const a=2.39*j+i
      filling.add(x+.47*r*Math.sin(a),y+.52*r*Math.cos(a),z+.27*r,.071)
    }
  }
  for(let i=0;i<22;i++){
    const x=37*(seed(i)-.5),z=-3.6*scatter(i),y=i%2===0?axon(x,z)+5.12+3*seed(i+52):-5.4-2.3*seed(i+71)
    const a=(scatter(i+21)-.5)
    const u=y<0?1.71:.96
    organelles.add(x,y,u,1.46,.61,.67,0,.08,a)
    for(let j=-4;j<5;j++){
      const h=.41-.013*j*j
      cristae.add(x+j*.29*Math.cos(a),y+j*.29*Math.sin(a),u+.36,.087,h,.09,.13,.22,a+.28*Math.cos(j))
    }
  }
  const channel=s.group(580,s.membrane(0xffffff,.24,1,1.8))
  const sites=Array.from({length:13},(_,i)=>(i-6)*Math.PI/.973)
  const cargo=particles(830,true,[[.31,1,.90],[.99,.62,.08]])
  const impulse=particles(380,true,[[.95,.60,.16],[.29,.78,1]])
  s.scene.add(cargo.points,impulse.points)
  const target=point(),q=point()
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,m:Medicine,phase:number,clock:number){
    const response=m.effect==='block'?transmission(m.at.block):1
    const travel=fraction(clock*.92)
    const h=renderer.domElement.height,d=renderer.getPixelRatio()
    const reached=m.strength.muscle
    cargo.begin(h,d,2,14)
    impulse.begin(h,d,3,16)
    channel.reset()
    for(const [i,x] of sites.entries())for(let j=0;j<7;j++){
      const offset=(j%3-1)*.425
      const z=.54-j*.59,y=plate(x+offset,z)
      for(let k=0;k<5;k++){
        const a=k*1.2566
        const radius=.188+.042*Math.sin(clock*6+i+j)
        channel.add(x+offset+radius*Math.cos(a),y+.07,z+radius*Math.sin(a),.127,.456,.135,
          .19*Math.sin(a),a,.16*Math.cos(a),k%2?0x6ba3b7:0x44688c)
      }
      const t=fraction(travel-.009*x-.047*seed(j))
      for(let k=0;k<6;k++) {
        const n=17*i+6*j+k
        const u=ease(t,.06+.18*scatter(n),.56)
        const across=.43*(.5-scatter(n))*Math.sin(Math.PI*u)
        q.set(x+offset+across,axon(x+offset,z)*(1-u)+(y+.47)*u,z+.26*seed(n))
        cargo.add(q,.213,1-ease(t,.55,.79))
      }
      for(let k=0;k<2;k++){
        const u=fraction(clock*.16+seed(i*13+j+k))
        q.set(x+offset+2.33*(1-u),y+.55+(1-u)*.79,z+.21*Math.sin(i+j))
        cargo.add(q,.24,Math.sqrt(reached)*Math.sin(u*Math.PI),1)
      }
      q.set(x+offset,y+.07,z+.17)
      const strength=m.mechanism==='depolarizing'?m.at.block*reached:0
      impulse.add(q,.83,strength*.84)
      const signal=ease(t,.42,.59)*(1-ease(t,.59,.88))
      q.set(x+offset,y-.61-ease(t,.48,.92)*3.62,1.1)
      impulse.add(q,.64,signal*response,1)
    }
    for(let i=0;i<141;i++){
      const x=44*(i/140-.5)
      q.set(x,plate(x,0)-.51,.49)
      impulse.add(q,.48,Math.exp(-((x-64*(travel-.68))**2)/12)*response,1)
    }
    impulse.end()
    cargo.end()
    const close=ease(phase,0,.73)
    target.set(5.7*(phase-.93),.56-.9*close,.6)
    s.render(renderer,out,frame,target,18*.27**close,.41*(phase-.68),-.11+.23*phase)
  }
  return {scene:s.scene,camera:s.camera,draw,dispose(){s.dispose();cargo.dispose();impulse.dispose()}}
}
