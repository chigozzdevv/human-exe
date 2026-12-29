import { Group,SphereGeometry,type WebGLRenderer } from 'three'
import { point,type Slide } from './slide.ts'
import { fraction,scatter,seed,suspension } from '../flow/particles.ts'

export function leukocyte(s:Slide){
  const cell=new Group()
  s.scene.add(cell)
  const coat=s.membrane(0xf3c9bd,.83,.4,1.44,{
    vertex:`float t=atan(p.z,p.x);
      float b=sin(p.x*9.+cos(5.*p.z))*sin(p.y*9.-p.z*4.);
      p.xyz*=1.+.039*cos(4.*t)*cos(1.57*p.y)+b*.021;`,
    opacity:'opacity*(.34+1.26*pow(1.-abs(n.z),1.5)+.32*a)',
  })
  const membrane=s.put(new SphereGeometry(1,96,68),coat)
  membrane.scale.set(6.11,5.82,6.16)
  membrane.renderOrder=7
  cell.add(membrane)
  const chromatin=s.membrane(0x5e498e,.67,1,2.33)
  const lobes=[point(-2.07,1.65,-.62),point(-1.61,-1.57,.71),point(2,-1.03,-.5),point(2.47,1.96,-.29)]
  cell.add(s.line(lobes,.34,chromatin).mesh)
  for(const [i,lobe] of lobes.entries()){
    const m=s.put(new SphereGeometry(1,46,29),chromatin)
    m.position.copy(lobe)
    m.scale.set(1.95,1.52,1.88).multiplyScalar(i===3?.83:1)
    m.rotation.set(.23,-.25,.76-i*.44)
    cell.add(m)
  }
  const granules=s.group(540,s.membrane(0xffffff,.58,.86,2.73),new SphereGeometry(1,9,7))
  const tips=s.group(1180,s.membrane(0xffdbce,.44,.48,1.96),new SphereGeometry(1,7,5))
  cell.add(granules.mesh,tips.mesh)
  const occupied=lobes.map(p=>({center:p,radius:1.95}))
  const p=point()
  for(let i=0;i<1180;i++){
    const u=2.39996*i,t=Math.acos(1-2*(i+.5)/1180),spike=.093+.189*scatter(i+113)
    p.setFromSphericalCoords(6.06+.83*spike,t,u)
    tips.add(p.x,p.y*.961,p.z,.061,spike,.066,Math.asin(p.z/p.length()),0,Math.atan2(-p.x,p.y))
  }
  for(let i=0;i<536;i++){
    p.setFromSphericalCoords(5.55*Math.cbrt(scatter(i+493)),Math.acos(1-2*seed(i)),5.62*i)
    if(lobes.some(l=>l.distanceTo(p)<1.82))continue
    const r=.086+.169*scatter(i)
    occupied.push({center:p.clone(),radius:r})
    granules.add(p.x,p.y,p.z,r,r*.82,r,.1,.52,.41,i%5===0?0x9e5978:i%3===1?0xca7772:0xf2c2a3)
  }
  const cytosol=point()
  let clearance=0
  for(let i=0;i<327;i++){
    p.setFromSphericalCoords(2.65+2.16*seed(i),Math.acos(2*scatter(i+281)-1),i*2.39996)
    let margin=5.42-p.length()
    for(const {center,radius} of occupied){
      if(margin<=clearance)break
      margin=Math.min(margin,center.distanceTo(p)-radius)
    }
    if(margin>clearance){clearance=margin;cytosol.copy(p)}
  }
  const drug=suspension(330)
  cell.add(drug.points)
  function adjust(renderer:WebGLRenderer,clock:number,plasma:number,cytosol:number) {
    drug.begin(renderer.domElement.height,renderer.getPixelRatio(),0,11)
    cell.rotation.set(.24*Math.sin(clock*.35),clock*.29,.37*Math.cos(clock*.46))
    for(let i=0;i<188;i++) {
      const t=clock*.72+2.39*i
      p.setFromSphericalCoords(2+3.42*Math.cbrt(seed(i)),Math.acos(1-2*scatter(i+42)),t*.34)
      if(lobes.some(l=>l.distanceTo(p)<1.93))continue
      drug.add(p,.29,cytosol*(.68+.34*Math.cos(t)),1)
    }
    for(let i=0;i<90;i++){
      const t=fraction(clock*.37+seed(i+81))
      p.setFromSphericalCoords(6.28+2.4*t,Math.acos(1-2*scatter(i+93)),2.27*i+.06*Math.sin(5*t))
      drug.add(p,.297,plasma*.83*Math.sin(t*Math.PI))
    }
    drug.end()
  }
  return {cell,adjust,cytosol,clearance,dispose:drug.dispose}
}
