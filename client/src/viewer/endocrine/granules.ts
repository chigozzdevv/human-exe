import { CatmullRomCurve3,DodecahedronGeometry,IcosahedronGeometry,SphereGeometry } from 'three'
import { discPaint,erythrocyte } from '../flow/erythrocyte.ts'
import { density,fraction,scatter,seed,suspension } from '../flow/particles.ts'
import { point,slide } from '../micro/slide.ts'
import type { Organ } from './fit.ts'
import type { Observation } from '../../simulation/activity.ts'

export type Signal=NonNullable<Observation['hormone']>
export function secretoryBed(){
  const start=point(-126,0),end=point(126,0)
  const curves=Array.from({length:5},(_,i)=>{
    const y=(i-2)*32,z=i===2?0:Math.sin(i*3.98)*13-5
    return new CatmullRomCurve3([start,point(-94,y*.44,z*.64),point(-63,y,z),point(-32,y+3,z-6),
      point(0,y+4,z+1),point(36,y-6,z),point(68,y+4,z+6),point(94,y*.44,z),end])
  })
  return {start,end,curves}
}

export function granules(organ:Organ) {
  const adrenal=organ==='adrenal'
  const s=slide(adrenal?0x351a16:0x281520)
  const {curves}=secretoryBed()
  const wall=s.membrane(0xcd5259,.062,.42,.72)
  const lining=s.group(316,s.membrane(0xf18a76,.22,.47,1.2))
  const sheet=s.membrane(0xffefcd,.12,.31,1.17)
  const cells=s.group(370,sheet,new DodecahedronGeometry(1,3))
  const nuclei=s.group(370,s.membrane(0x7f4666,.18,1,1.12))
  const reserves=s.group(4800,s.membrane(adrenal?0xffb53c:0xa9a5ff,.07,.85,4.37),new SphereGeometry(1,7,5))
  const axis=point(),membrane=point(),p=point()
  const sources:{i:number,u:number,start:typeof p,end:typeof p}[]=[]
  for(const [i,curve] of curves.entries()){
    s.line(curve.points,6.48,wall,128,25)
    for(let j=0;j<61;j++){
      curve.getPointAt(j/61,p)
      const t=j*2.399+i
      lining.add(p.x,p.y+Math.cos(t)*6.38,p.z+Math.sin(t)*6.38,3.5,1,.72,t)
    }
    for(let j=0;j<52;j++) {
      const u=.145+seed(j*13+i*53)*.71
      const t=j*2.398+i*3.54+scatter(j+101*i)*2.94
      if(Math.sin(t)>.77 && i===2)continue
      const end=curve.getPointAt(u)
      axis.set(0,Math.cos(t),Math.sin(t))
      const center=end.clone().addScaledVector(axis,14.3)
      const c=adrenal?0xec9771:scatter(i*53+j)>.24?0xd48a9f:0xb18fba
      cells.add(center.x,center.y,center.z,8.2,7.48,8.12,t,i*.41,j*.251,c)
      p.copy(center).addScaledVector(axis,2.7)
      nuclei.add(p.x,p.y,p.z,2.96,2.74,3.17,t)
      if(!adrenal&&c!==0xd48a9f)continue
      for(let k=0;k<17;k++) {
        const phi=2*Math.PI*scatter(1209*i+55*j+k)
        const d=4.9*seed(k+41*j)**.5
        membrane.copy(center).addScaledVector(axis,-1.24-2.66*scatter(k*10+j))
        membrane.x+=Math.cos(phi)*d
        membrane.y+=Math.sin(phi)*axis.z*d
        membrane.z-=Math.sin(phi)*axis.y*d
        reserves.add(membrane.x,membrane.y,membrane.z,.42+.34*seed(k+i))
      }
      sources.push({i,u,start:membrane.clone(),end})
    }
  }
  const support=s.group(2050,s.membrane(0xffffff,.26,.89,.44),new DodecahedronGeometry(1,1))
  const centers=s.group(2050,s.membrane(0xa2677c,.068,1,.92),new SphereGeometry(1,10,7))
  for(let i=0;i<2028;i++){
    const radius=8.6*Math.sqrt(i)+7*scatter(i*3)
    const angle=i*2.399963
    const x=radius*Math.cos(angle)+9*scatter(i*3+1)
    const y=radius*Math.sin(angle)+9*scatter(i*3+2)
    const z=-49+10*Math.sin(x*.044+y*.095)+9*scatter(i*7)-Math.max(radius-141,0)*scatter(i*11)*.77
    const r=(9.4+3.8*seed(i))*(1-Math.max(0,radius-285)*.005)
    const light=scatter(i*11)+.34*Math.cos(x*.052+y*.17)>.6
    support.add(x,y,z,r,r*.87,r,seed(i)*2,seed(i*3)*3,i*.25,adrenal?light?0xa85943:0x964337:light?0xa44f62:0x833456)
    centers.add(x,y,z+6,3,3.46,3.27)
  }
  const acini=s.group(3460,s.membrane(0xffffff,.59,1,.062),new IcosahedronGeometry(1,1))
  const spaces=s.group(3460,s.membrane(0xae828a,.22,.51,.049),new IcosahedronGeometry(1,0))
  for(let i=0;i<3400;i++){
    const t=i*2.39996323+.062*scatter(i+6039)
    const d=(128+24*scatter(i+78))*Math.exp(i/889)
    const x=d*Math.cos(t),y=d*Math.sin(t)
    const radius=d*(.064+.049*scatter(i))
    const z=radius*(.89*scatter(i)-1.69)+Math.sin(x*.029)*radius*.28
    const depth=z-92*Math.max(0,Math.min(1,(389-d)*.008+scatter(i+9)-.67))
    const color=adrenal?(i%4?0xad4e3a:0xdd8c65):(i%4?0xb96e6f:0xd59a82)
    acini.add(x,y,depth,radius,radius*.93,radius*.84,t,t*3.7,t*.23,color)
    spaces.add(x,y,depth+radius*.71,radius*.33,radius*.23,radius*.18,.34,t*.27,t*.43)
  }
  if(adrenal) {
    const fiber=s.membrane(0xffbe60,.12,.77,.42)
    const ends=s.group(12,s.membrane(0xfec26f,.12,.88,.81))
    const target=sources.filter(v=>v.i===2&&v.start.y>4).sort((a,b)=>a.start.x-b.start.x)
    for(let i=0;i<Math.min(target.length,9);i++) {
      const q=target[Math.floor(target.length*i/9)].start
      s.line([point(-275,99,-8),point(-110,89,-12),point(-81,38,-9),
        point(-63+i*6,24,-7),point(q.x-6,q.y+7,q.z-8),q],.68,fiber)
      ends.add(q.x,q.y,q.z,1.53,1.82,1.81)
    }
  }
  const flow=s.group(91,discPaint(s,0xc53028),erythrocyte(15))
  const signals=suspension(1240)
  signals.points.renderOrder=-1
  s.scene.add(signals.points)
  function carried(clock:number,signal:Signal,emit:(p:typeof axis,weight:number,channel:number)=>void){
    for(const [i,item] of sources.entries()){
      const u=fraction(clock*.53+scatter(i))
      for(let j=0;j<2;j++){
        const id=i*2+j
        const weight=density(signal.concentration,id)
        if(!weight)continue
        curves[item.i].getPointAt(fraction(clock*.258+seed(id)),p)
        p.y+=Math.sin(i+j+u*2*Math.PI)*4
        emit(p,weight,item.i)
      }
    }
  }
  function advance(clock:number,signal:Signal,height:number,dpr:number) {
    flow.reset()
    signals.begin(height,dpr,0,13)
    for(let i=0;i<curves.length;i++){
      const path=curves[i]
      for(let j=0;j<16;j++){
        const t=fraction(j/16+seed(i)+clock*.258)
        path.getPointAt(t,p)
        flow.add(p.x,p.y,p.z,1,.97,1,seed(i+j)*2.78,t*4,clock*.34+j*2.347)
      }
    }
    const r=point()
    for(const [i,item] of sources.entries()) {
      const u=fraction(clock*.53+scatter(i))
      r.subVectors(item.end,item.start).normalize()
      const released=density(signal.activity,i+34)
      if(released>0) {
        p.lerpVectors(item.start,item.end,Math.min(1,u/.42))
        if(u>.42)curves[item.i].getPointAt(item.u+(1-item.u)*(u-.42)/.58,p)
        signals.add(p,.89,released*Math.sin(Math.PI*u)**.44,Number(!adrenal))
      }
      if(signal.glucose!=null) {
        p.copy(item.end).addScaledVector(r,-u*9)
        signals.add(p,.73,density(signal.glucose,i)*Math.sin(Math.PI*u))
      }
    }
    carried(clock,signal,(p,w)=>signals.add(p,.98,w,Number(!adrenal)))
    signals.end()
  }
  return {s,advance,carried,capacity:2*sources.length,dispose(){signals.dispose();s.dispose()}}
}
