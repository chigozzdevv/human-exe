import { CatmullRomCurve3, Vector3 } from 'three'
import { point,type Slide } from '../micro/slide.ts'
import { erythrocyte } from '../flow/erythrocyte.ts'
import { fraction,seed,scatter } from '../flow/particles.ts'
import { taper } from '../flow/taper.ts'
import { junction } from './layers.ts'

export function dermalLoop() {
  const origin=point(-2210,338),exit=point(-2210,-338)
  const feed=new CatmullRomCurve3([origin,point(-1840,465,43),point(-1210,489,61),point(-834,273,42),point(-503,0,18)])
  const drain=new CatmullRomCurve3([point(-597,0,-94),point(-935,-391,-56),point(-1514,-443,-139),point(-1866,-422,-70),exit])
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
    const branch=feed.getPointAt(.088+i*.123)
    const returning=drain.getPointAt(.922-i*.118)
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

export function circulation(s:Slide) {
  const network=dermalLoop()
  const red=s.membrane(0xdd4844,.09,.83,.048),blue=s.membrane(0x497ec2,.13,.78,.044)
  const wall=s.membrane(0xf38176,.083,.6,.061)
  s.put(taper(network.feed,t=>38-16*t,86,16),red)
  s.put(taper(network.drain,t=>25+13*t,86,16),blue)
  for(const loop of network.bed)
    s.put(taper(loop.path,t=>5.2+4.5*(2*t-1)**2,143,10),wall)
  for(const path of network.coil) s.put(taper(path,t=>6.8+2.4*(t-.5)**2,108,9),wall)
  const blanket=s.membrane(0xd16557,.104,.76,.055)
  for(const path of network.branches)s.put(taper(path,t=>6.3+4.6*(2*t-1)**4,140,12),blanket)
  const cells=s.group(2200,s.membrane(0xb52c22,.07,1,.15),erythrocyte(10))
  const p=new Vector3()
  const all=[network.feed,...network.bed.map(p=>p.path),network.drain,...network.coil,...network.branches]
  function flow(time:number) {
    cells.reset()
    for(const [i,item] of all.entries()) {
      const main=i===0||i===network.bed.length+1
      for(let j=0;j<65;j++){
        const phase=fraction((i*43+j)/65+time*(main?.67:.41))
        item.getPointAt(phase,p)
        if(main) {
          p.x+=Math.sin(j*31)*12
          p.z+=Math.cos(j)*11
        }
        cells.add(p.x,p.y,p.z,1,1.37,.87,seed(j)*6,phase*9,j+phase)
      }
    }
  }
  return {network,flow}
}
