import { Euler,Group,Quaternion,Vector3,IcosahedronGeometry,SphereGeometry } from 'three'
import { scatter } from '../flow/particles.ts'
import { point,type Slide } from '../micro/slide.ts'
import { curvature,midplane } from './boundary.ts'
import { patch } from './organelle.ts'

export function lysosome(s:Slide,root:Group){
  const radius=Math.abs(curvature('vesicle'))
  const membrane=s.membrane(0xb05643,.187,1,.016,{
    color:`
      color*=.71+.23*light+.2*rim;
      color+=vec3(.054,.021,.017)*fleck(P*.041);
    `,
  })
  const cut=Math.asin(.8)
  for(const face of [-1,1]){
    const wall=patch(93,74,(u,v)=>{
      const theta=Math.PI*u,phi=cut+(Math.PI-cut)*v
      const r=radius+face*21
      return point(r*Math.cos(theta)*Math.sin(phi),radius-r*Math.cos(phi),-r*Math.sin(theta)*Math.sin(phi))
    })
    root.add(s.put(wall,membrane))
  }
  const rim=s.membrane(0xd48b59,.092,1,.024)
  for(const sign of [1,-1]){
    root.add(s.put(patch(94,3,(u,v)=>{
      const phi=cut+(Math.PI-cut)*u,r=radius+42*(v-.5)
      return point(sign*r*Math.sin(phi),radius-r*Math.cos(phi),0)
    }),rim))
  }
  const contents=s.group(248,s.membrane(0xffca88,.24,1,.029,{
    color:'color*=.54+.21*rim+.19*light;',
  }),new IcosahedronGeometry(1,1))
  for(let i=0;i<248;i++){
    const v=point().setFromSphericalCoords((radius-224)*Math.cbrt(scatter(i+378)),Math.acos(2*scatter(i+18)-1),2.39996*i)
    const r=36+107*scatter(i+138)
    contents.add(v.x,radius+v.y,-Math.abs(v.z),r,.72*r,r,i,.7*i,0,i%3?0xfcc390:0x6abfcb)
  }
  root.add(contents.mesh)
}

export function secretoryGranules(s:Slide,root:Group,membrane:boolean){
  const cases=s.group(21,s.membrane(0xbe7969,.12,.42,.003,{
    opacity:'opacity*(.44+.56*rim)',
    color:'color+=.194*rim;',
  }),new SphereGeometry(1,32,24))
  const cores=s.group(21,s.membrane(0x9273a3,.194,1,.004,{
    color:`
      float band=.5+.5*cos(.076*P.y+1.61*b);
      color*=.51+.21*light+.43*rim+.12*band;
    `,
  }),new IcosahedronGeometry(1,3))
  root.add(cases.mesh,cores.mesh)
  for(let j=0;j<3;j++)for(let i=-3;i<=3;i++){
    const k=j*7+i+3
    const x=3410*i+(j%2)*1560
    const z=-1444-490*scatter(k+21)
    const r=1380+183*scatter(k+244)
    const y=membrane?midplane(x,z)-r-286-3520*j:(j-1)*3640
    if(!membrane&&x*x+y*y<r*r*2)continue
    cases.add(x,y,z,r,r,r)
    const size=r*(.57+.14*scatter(k+49))
    cores.add(x,y,z,size,.94*size,size,.79*k,k,.57*k)
  }
}

export function lipidInterface(s:Slide,root:Group,clearance:number){
  const face=s.membrane(0xca853c,.201,1,.004,{
    color:`
      float oil=fleck(P*.00097+.4*a);
      color*=.67+.31*oil+.28*rim;
      color+=vec3(.35,.24,.021)*gleam;
    `,
  })
  const drop=(x:number,z:number)=>-clearance-(x*x+z*z)/37000+39*Math.sin(.001*x)*Math.sin(.002*z)
  const boundary=patch(107,48,(u,v)=>{
    const x=(u-.5)*17800,z=122-7600*v
    return point(x,drop(x,z),z)
  })
  root.add(s.put(boundary,face))
  const coat=s.group(1300,s.membrane(0xe6bd78,.11,.76,.068),new SphereGeometry(1,8,5))
  for(let i=0;i<1300;i++){
    const x=(scatter(i+769)-.5)*3060,z=98-430*scatter(i+417)
    const r=5+6*scatter(i+888)
    coat.add(x,drop(x,z)+2,z,r,r*.73,r)
  }
  root.add(coat.mesh)
}

export function membraneSkeleton(s:Slide,root:Group){
  const spectrin=s.membrane(0x78a69f,.17,1,.038)
  const nodes=s.group(200,s.membrane(0x965a5b,.14,1,.025),new SphereGeometry(1,9,7))
  const at=(i:number,j:number)=>{
    const x=745*(i+(j%2)*.5),z=-95-j*646
    return point(x,midplane(x,z)-131,z)
  }
  const links=s.group(600,spectrin,new SphereGeometry(1,8,5))
  const basis=new Vector3(1,0,0),angle=new Euler(),rotation=new Quaternion()
  root.add(nodes.mesh,links.mesh)
  for(let j=0;j<9;j++)for(let i=-10;i<=10;i++){
    const p=at(i,j)
    nodes.add(p.x,p.y,p.z,66,38,38,0,j*.38)
    for(const q of [at(i+1,j),at(i,j+1),at(i+(j%2?1:-1),j+1)]){
      const d=q.clone().sub(p),c=q.add(p).multiplyScalar(.5)
      angle.setFromQuaternion(rotation.setFromUnitVectors(basis,d.clone().normalize()),'ZXY')
      links.add(c.x,c.y,c.z,d.length()*.51,14,14,angle.x,angle.y,angle.z)
    }
  }
}
