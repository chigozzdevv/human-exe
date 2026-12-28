import { IcosahedronGeometry,PlaneGeometry,SphereGeometry,type Vector3 } from 'three'
import { scatter } from '../flow/particles.ts'
import { point,type Slide } from '../micro/slide.ts'
import type { Scene } from '../../simulation/molecular/library.ts'

const colors={
  extracellular:[0x42677b,0x276a77,0x84575b],
  cytosol:[0x453d58,0xa15751,0x2f7082],plasma:[0x994038,0xad6855,0x6b3345],
  membrane:[0x8b4d42,0xc27d62,0x35586b],erythrocyte:[0x982837,0xba4a3c,0x5f2431],
  reticulum:[0x3d6272,0x177682,0x3b677b],mitochondrion:[0x773d4b,0x553b6c,0x774f72],nucleus:[0x503b65,0x6b7388,0x8a6291],
}

function folds(s:Slide,extent:number,matrix:boolean) {
  const lining=s.membrane(matrix?0xb45850:0x297b79,.38,1,.044,{
    color:`
      float band=sin(.171*P.z+.71*b+.44*a);
      float mottled=highlight(normalize(n+vec3(.25,.08,.0)));
      color*=.88+band*.115;
      color+=vec3(.46,.38,.26)*(.58*rim+.2*g+.46*mottled);
    `,
  })
  const boundary=Math.max(146,extent+72)
  const walls:ReturnType<Slide['put']>[]=[]
  for(const sign of [-1,1]){
    const plane=new PlaneGeometry(2000,1800,100,90)
    const pos=plane.attributes.position
    for(let i=0;i<pos.count;i++){
      const u=pos.getX(i),v=pos.getY(i)
      const distance=boundary+u*u*.00021+v*v*.00038+24*Math.cos(u*.017+sign*v*.004)+15*Math.sin(v*.027+u*.013)
      const a=matrix?.74:.23
      const y=distance*sign
      pos.setXYZ(i,u*Math.cos(a)-y*Math.sin(a),u*Math.sin(a)+y*Math.cos(a),v)
    }
    plane.computeVertexNormals()
    walls.push(s.put(plane,lining))
  }
  return (span:number)=>{for(const w of walls)w.visible=span>64}
}

export function fluid(s:Slide,environment:Scene['environment'],extent:number) {
  const wall=environment==='mitochondrion'||environment==='reticulum'?folds(s,extent,environment==='mitochondrion'):undefined
  const far=s.membrane(0xffffff,.32,1,.065,{
    color:`
      float halo=.44+.56*rim;
      color*=.51+.82*halo;
    `,
  })
  const pigment=colors[environment]
  const shapes=s.group(640,far,new IcosahedronGeometry(1,2))
  for(let i=0;i<640;i++){
    const r=6+18*scatter(i+48)
    const p=point().setFromSphericalCoords(extent+r+8+252*scatter(i+975),Math.acos(2*scatter(i+711)-1),i*2.39996)
    if(environment==='membrane'&&Math.abs(p.y)<r+32)continue
    if(p.z>0&&Math.hypot(p.x,p.y)<78+r)continue
    shapes.add(p.x,p.y,p.z,r,.56*r,.83*r,i*.716,i,i*.3,pigment[i%3])
  }
  const particles=s.group(1220,s.membrane(0x8bc0c6,.056,.38,.41,{
    opacity:'opacity*(.5+.4*rim)*(1.-smoothstep(.72,1.26,abs(dz-near)/range))',
  }),new SphereGeometry(1,8,5))
  const centers=Array.from({length:1220},(_,i)=>{
    const radius=extent*.69+8+155*scatter(i+6)
    return point().setFromSphericalCoords(radius,Math.acos(2*scatter(i+116)-1),2.39996*i)
  })
  const sites=s.group(380,s.membrane(0x79a4b3,.016,.43,.6),new SphereGeometry(1,10,8))
  const local=Array.from({length:380},(_,i)=>
    point(110*(scatter(i+178)-.5),86*(scatter(i+14)-.5),53*scatter(i+462)+extent*.34))
  function update(clock:number,look:Vector3,span:number,z:number,level:number) {
    wall?.(span)
    shapes.mesh.visible=span>19
    particles.mesh.visible=span>28
    if(particles.mesh.visible){
      particles.reset()
      for(const [i,p] of centers.entries()){
        const t=clock*.42+i*14
        const radius=1.02+1.43*scatter(i+19)
        if(environment==='membrane'&&Math.abs(p.y)<26)continue
        if(p.z>look.z&&Math.hypot(p.x-look.x,p.y-look.y)<.33*span)continue
        particles.add(p.x+2.4*Math.sin(t),p.y+3.1*Math.cos(t*.54),p.z,radius,radius*.7,radius,t,0,t*.7)
      }
    }
    sites.mesh.visible=span<80
    if(!sites.mesh.visible)return
    sites.reset()
    for(const [i,p] of local.entries()){
      const t=i*5+clock*.59
      const x=p.x+.68*Math.sin(t),y=p.y+.47*Math.cos(.784*t),a=p.z+.31*Math.sin(t*1.164)
      if(a>z+6||Math.hypot(x-look.x,y-look.y)<span*.61)continue
      const r=.45+.24*scatter(i)
      sites.add(x,y,a,r,.87*r,r,t,0,0,scatter(i+127)<level*.33?0xd48d51:0x79a4b3)
    }
  }
  return update
}
