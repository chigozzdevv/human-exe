import { CatmullRomCurve3, Vector3 } from 'three'
import { point,type Slide } from '../micro/slide.ts'
import { discPaint,erythrocyte } from '../flow/erythrocyte.ts'
import { seed,scatter } from '../flow/particles.ts'
import { taper } from '../flow/taper.ts'
import { rings,fork,join,dermalTransport } from './transport.ts'
import { sampleLumen,type parcelField } from '../flow/volume.ts'
import { junction } from './layers.ts'

export function dermalLoop() {
  const origin=point(-2210,338),exit=point(-2210,-338)
  const feed=new CatmullRomCurve3([origin,point(-2104,323),point(-1840,465,43),point(-1210,489,61),point(-834,273,42),point(-503,0,18)])
  const drain=new CatmullRomCurve3([point(-597,0,-94),point(-935,-391,-56),point(-1514,-443,-139),point(-1866,-422,-70),point(-2104,-323),exit])
  const bed=Array.from({length:17},(_,i)=>{
    const y=(i-8)*241,z=(scatter(i+11)-.41)*316
    const head=junction(y,z)-21
    const middle=point(head,y,z)
    const fork=Math.abs(y)*.037
    const supply=[feed.points.at(-1)!,point(-485+fork,y*.42,z*.53),point(-372,y-43,z+6),point(-266,y-21,z)]
    const back=[point(-284,y+32,z-4),point(-401,y+54,z-38),point(-570+fork,y*.64,z-41),drain.points[0]]
    const path=new CatmullRomCurve3([...supply,point(head-28,y-12,z),middle,point(head-26,y+13,z),...back])
    return {path,head,middle}
  })
  const coil=Array.from({length:5},(_,i)=>{
    const branch=feed.getPointAt(fork(i)/rings)
    const returning=drain.getPointAt(join(i)/rings)
    const t=seed(i)*Math.PI
    const coords=Array.from({length:28},(_,j)=>{
      const a=.29-j*.123,r=221+62*seed(i+3)+14*Math.sin(j*1.17+i)
      return point(-1610+535*i/5+79*Math.cos(2*a+t),r*Math.cos(a),62+Math.sin(a)*r)
    })
    return new CatmullRomCurve3([branch,...coords,returning])
  })
  const branches=Array.from({length:8},(_,k)=>{
    const a=k*Math.PI/4
    const r=230+45*seed(k+4)
    const mid=Array.from({length:23},(_,j)=>{
      const t=j/22
      const phase=a+.16*Math.cos(7*t+a)
      const wave=r*(.86+.12*Math.sin(16*t+2*a))
      return point(-2650+wave*Math.cos(phase),347-694*t,200+wave*.84*Math.sin(phase)+12*Math.cos(20*t+a))
    })
    return new CatmullRomCurve3([origin,point(-2370,315+.16*mid[0].y,mid[0].z*.65),
      ...mid,point(-2370,-352,mid.at(-1)!.z*.64),exit])
  })
  return {feed,drain,bed,origin,exit,coil,branches}
}

export function circulation(s:Slide,field:ReturnType<typeof parcelField>) {
  const network=dermalLoop(),transport=dermalTransport(network)
  const microns={value:1}
  function lining(channel:number,tint:number,alpha:number){
    const m=s.membrane(tint,.09,alpha,.048,{
      library:sampleLumen+'\nuniform float microns,channel;',
      color:`vec2 parcel=suspended(microns,channel);
        float pulse=parcel.x*(1.-rim);
        color=mix(color,mix(vec3(.44,.018,.052),vec3(.96,.43,.087),parcel.y),pulse);`,
      opacity:'opacity+.29*pulse'
    })
    Object.assign(m.uniforms,field.uniforms,{microns,channel:{value:channel}})
    return m
  }
  const sections=transport.paths.map(({path,width,steps,sides,tint,alpha},i)=>
    s.put(taper(path,width,steps,sides),lining(i+2,tint,alpha)))
  const material=discPaint(s,0xb52c22)
  const cells=s.group(2000,material,erythrocyte(10))
  const close=s.group(2000,material,erythrocyte(26))
  const p=new Vector3()
  function flow(time:number,range:number,focus?:Vector3) {
    microns.value=range
    cells.reset()
    close.reset()
    transport.perfuse(time,p,(p,r,_,j,phase)=>{
      const offset=Math.max(0,r-4)*.53
      const group=focus&&p.distanceToSquared(focus)<410**2?close:cells
      group.add(p.x+offset*Math.sin(j*31),p.y,p.z+offset*Math.cos(j),1,1.2,.93,seed(j)*6,phase*9,j+phase)
    })
  }
  return {network,transport,sections,lining,flow}
}
