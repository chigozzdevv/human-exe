
import { Group, SphereGeometry, type Vector3,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js'
import type { Frame } from '#player'
import { baseline,type Vitals } from '../../simulation/vitals.ts'
import { engine } from '../../simulation/engine.ts'
import { edgeIndex } from '../../simulation/transport.ts'
import type { Medicine } from '../../simulation/medicine/index.ts'
import { fraction,scatter,particles,seed } from '../flow/particles.ts'
import { resistanceRadius } from '../muscle/connection.ts'
import { erythrocyte } from '../flow/erythrocyte.ts'
import { point,slide } from './slide.ts'
import { ease } from '../atlas/journey.ts'

const supply=edgeIndex('archL','distal')
const radius=resistanceRadius
const period=180
const wallWidth=14
let bounds:{min:number,max:number}|undefined

export function pulse(systolic:number,diastolic:number,reference:number) {
  if(!Number.isFinite(systolic+diastolic+reference)||systolic<diastolic||diastolic<0)
    throw RangeError('Invalid arterial pressure')
  if(!bounds) {
    const pressures=Array.from({length:1024},(_,i)=>engine.cardiac(baseline.pulse,i/1024,14))
    bounds={min:Math.min(...pressures),max:Math.max(...pressures)}
  }
  const t=Math.max(0,Math.min(1,(reference-bounds.min)/(bounds.max-bounds.min)))
  const pressure=diastolic+(systolic-diastolic)*t
  const width=radius*Math.sqrt(1+.0037*(pressure-90))
  const area=(radius+wallWidth)**2-radius**2
  return {pressure,t,width,outer:Math.sqrt(width*width+area)}
}

export function artery() {
  const s=slide(0x200f1a)
  const wall=new Group()
  s.scene.add(wall)
  const coord=(x:number,r:number,a:number,p:Vector3)=>{
    const dz=.127*Math.sin(7*a+.33*x)+.18*Math.sin(x*.62+14*a)+.38*Math.cos(a*2+x*.12)
    return p.set(x,(r+dz)*Math.cos(a),(r+dz)*Math.sin(a))
  }
  const arc=(v:number)=>Math.PI-.14+v*(Math.PI+.28)
  const change={value:0}
  function coat(inner:number,outer:number,color:number,relief:number) {
    const m=s.membrane(color,relief,1,.73,{
      common:'uniform float change;',
      vertex:'p.yz*=sqrt(1.+change/dot(p.yz,p.yz));'
    })
    m.uniforms.change=change
    const put=(f:(u:number,v:number,p:Vector3)=>void,n:number,k:number)=>{
      const mesh=s.put(new ParametricGeometry(f,n,k),m)
      mesh.frustumCulled=false
    }
    if(inner===radius||outer===radius+wallWidth){
      const r=inner===radius?inner:outer
      put((u,v,p)=>{coord(period*(u-.5),r,arc(v),p)},100,72)
    }
    for(const edge of [0,1]){
      put((u,v,p)=>{coord(period*(u-.5),inner+(outer-inner)*v,arc(edge),p)},156,3)
      put((u,v,p)=>{coord(period*(edge-.5),inner+(outer-inner)*u,arc(v),p)},3,60)
    }
  }
  coat(32,33.6,0xc56c65,.62)
  coat(33.6,34.4,0xedb476,.37)
  coat(34.4,40.8,0xa3414d,.58)
  coat(40.8,41.4,0xf3a370,.4)
  coat(41.4,46,0x986064,.82)
  const lining=s.group(310,s.membrane(0xd2776d,.49,1,.88))
  const nuclei=s.group(360,s.membrane(0x78394c,.4))
  const fibres=s.group(350,s.membrane(0xc06259,.3))
  const thread=s.group(440,s.membrane(0xc78c7e,.34),new SphereGeometry(1,10,6))
  wall.add(lining.mesh,nuclei.mesh)
  const media=new Group()
  s.scene.add(media)
  media.add(fibres.mesh,thread.mesh)
  const p=point()
  for(let i=0;i<14;i++) for(let j=0;j<16;j++){
    const k=i*16+j
    const x=(i-6.5)*12+(j%2===0?-2.72:2.72)
    const a=arc((j+.5+.09*Math.cos(i))/(16))
    coord(x,32,a,p)
    lining.add(x,p.y,p.z,8.3,.69,4.84,a,0,.006*Math.sin(k))
    coord(x+.48,31.5,a,p)
    nuclei.add(p.x,p.y,p.z,2.31,.47,1.24,a,0,.023*Math.cos(k))
  }
  for(const edge of [0,1]){
    const a=arc(edge)
    for(let i=0;i<52;i++){
      const x=(i-25.5)*3.35
      for(let j=0;j<3;j++){
        coord(x+Math.cos(j+i)*.67,35.45+j*2.08,a,p)
        const d=scatter(i*11+j)
        fibres.add(p.x,p.y,p.z,2.27,1.13,1.32,a,.24,.21*Math.sin(j+i),d>.45?0xc05e58:0xb14847)
        if(d<.36)nuclei.add(p.x,p.y,p.z+1.06,1.14,.48,.51,a,.21,.2*Math.cos(i))
      }
      for(let j=0;j<4;j++){
        coord(x,42+3.26*seed(i+j),a,p)
        thread.add(p.x,p.y,p.z+.27,2.1+2*seed(j),.37,.4,a,.085,scatter(i+j)-.5)
      }
    }
  }
  const cells=s.group(500,s.membrane(0xcd2632,.13,1,.85,{local:true}),erythrocyte(22))
  const parcel=particles(492,true)
  s.scene.add(parcel.points)
  const center=point()
  function draw(renderer:WebGLRenderer,out:WebGLRenderTarget|null,frame:Frame,m:Pick<Medicine,'levels'|'products'|'at'>,phase:number,v:Vitals){
    const {width,outer}=pulse(m.at.systolic,m.at.diastolic,v.heart.pressure[6])
    const fluidTime=v.seconds+v.heart.offset[6]
    const parent=m.levels[supply]
    const product=m.products?.[supply]??0
    const scale=width/radius
    wall.scale.set(1,scale,scale)
    change.value=width*width-radius*radius
    const expansion=(width+outer)/(radius*2+wallWidth)
    media.scale.set(1,expansion,expansion)
    cells.reset()
    parcel.begin(renderer.domElement.height,renderer.getPixelRatio(),3.8,22)
    for(let j=0;j<34;j++){
      const a=2*Math.PI*seed(j)
      const radius2=Math.sqrt((j+.5)/34)
      const velocity=84-43*radius2**2
      for(let k=0;k<14;k++){
        const i=j*14+k
        const t=fraction((k+.42*scatter(i))/14+fluidTime*velocity/period+seed(j*7))
        const angle=a+.036*Math.sin(i+.6*v.seconds)
        const r=(width-4.05)*radius2
        cells.add(period*(t-.5),Math.cos(angle)*r,Math.sin(angle)*r,.97,.91,1,
          .6*v.seconds+i*3.21,.62*Math.sin(i*4+v.seconds),j+.16*v.seconds)
        const drug=i%3!==1
        const q=fraction(t+.022)
        const dose=drug?parent:product
        coord(period*(q-.5),r+.47,angle+.217,p)
        parcel.add(p,2.32,1-Math.exp(-6*dose),Number(!drug))
      }
    }
    parcel.end()
    const near=ease(phase,0,.42)*(1-ease(phase,.68,1))
    center.set(11*(phase-.5),-width*near*.89,3)
    s.render(renderer,out,frame,center,112*.41**near,.21+.85*(phase-.5),.19*near)
  }
  return {draw,dispose(){s.dispose();parcel.dispose()}}
}
