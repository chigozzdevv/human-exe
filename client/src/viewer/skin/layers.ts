import { DodecahedronGeometry,SphereGeometry } from 'three'
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js'
import { scatter,seed } from '../flow/particles.ts'
import { point,type Slide } from '../micro/slide.ts'

export const ridge=(y:number,z:number)=>11*Math.sin(.016*y+.002*z)+3.6*Math.sin(.039*y-.004*z)+2*Math.cos(.15*y+.072*z)
export const junction=(y:number,z:number)=>-121+29*Math.sin(.022*y+.002*z)+11*Math.sin(.047*y-.015*z)

export function layers(s:Slide) {
  const matrix=s.membrane(0xd88a75,.13,1,.015)
  const cornified=s.membrane(0xe7aa7e,.16,.89,.046)
  const cooling=s.membrane(0xffd19f,.33,.96,.026)
  const pad=s.membrane(0xbb604e,.18,1,.023)
  const surface=(depth:(y:number,z:number)=>number,width:number,material:typeof matrix)=>{
    const g=new ParametricGeometry((u,v,p)=>{
      const y=(u-.5)*7100,z=width-2420*v
      p.set(depth(y,z),y,z)
    },321,34)
    return s.put(g,material)
  }
  surface((y,z)=>ridge(y,z),487,cooling)
  surface((y,z)=>junction(y,z),441,pad)
  s.put(new ParametricGeometry((u,v,p)=>{
    const x=-5120*u,y=(v-.5)*8200
    p.set(x,y,-723+36*Math.sin(x*.019+y*.011))
  },102,150),matrix)
  s.put(new ParametricGeometry((u,v,p)=>{
    const y=(v-.5)*7600
    p.set(ridge(y,477)-u*26,y,474+3*Math.sin(y*.04))
  },4,266),cornified)
  const fat=s.group(2840,s.membrane(0xf6bd6d,.096,.75,.018),new DodecahedronGeometry(1,1))
  const edges=s.group(2840,s.membrane(0x9e645d,.117,.86,.034),new SphereGeometry(1,7,5))
  for(let i=0;i<2810;i++){
    const x=-2260-2520*scatter(i)
    const y=(seed(i)-.5)*6880,z=scatter(i+18)*752-553
    const lumen=Math.abs(y)<424&&x>-3240&&z>-110
    if(lumen)continue
    const d=51+31*scatter(i+234)
    fat.add(x,y,z,d,d*1.1,d*.95,i,2.791*i,3.98*i)
    edges.add(x+d*.58,y+d*.36,z+d*.58,5,8,4,1+i*.63,.51,3.98*i)
  }
  const cells=s.group(3130,s.membrane(0xffffff,.17,.88,.067),new DodecahedronGeometry(1,1))
  const nuclei=s.group(2800,s.membrane(0x823855,.17,1,.098),new SphereGeometry(1,9,6))
  for(let i=-185;i<=185;i++) {
    const y=i*17,z=452
    for(let j=0;j<7;j++){
      const t=j/7
      const center=y+4.6*(j%3)
      const x=junction(center,z)*(1-t)+t*(ridge(center,z)-24)
      const radius=6+(1-t)*8
      cells.add(x,center,z,radius,10,11,.1,.3,Math.sin(center*.026)*.18,j<2?0xbe6771:j<5?0xe48b7e:0xeba570)
      if(j<6)nuclei.add(x,center,z+9,3+2*(1-t),3.9,2.9)
    }
  }
  const collagen=s.membrane(0xffccb4,.12,.43,.024)
  const connective=s.group(1980,s.membrane(0xf6a68c,.19,.46,.038),new SphereGeometry(1,8,5))
  for(let i=0;i<1820;i++) {
    const y=(seed(i)-.5)*6650
    const d=-180-scatter(i+9)*2170,z=930*scatter(i+22)-632
    connective.add(d,y,z,7+5*seed(i+2),43+73*scatter(i+317),7,i*.602,.12,.73*Math.sin(d*.005+y*.01))
  }
  for(let i=0;i<52;i++) {
    const phase=scatter(i)*19
    const coords=Array.from({length:30},(_,j)=>{
      const y=(j-14.5)*188+38*Math.sin(j*2.1+phase)
      const x=-221-2020*seed(i)+32*Math.sin(j*.74+phase)
      return point(x,y,124*Math.sin(j*.61+phase)-371+80*Math.sin(i+3))
    })
    s.line(coords,5+8*scatter(i+108),collagen,80,5)
  }
  return cooling
}
