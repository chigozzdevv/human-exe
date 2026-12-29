import { BufferGeometry,CylinderGeometry,SphereGeometry } from 'three'
import { alveolarDuct,liningRadius } from '../chest/acini.ts'
import { scatter } from '../flow/particles.ts'
import { cellular } from './tissue.ts'
import { point,type Slide } from './slide.ts'

export function airSac(s:Slide){
  const {points,index}=alveolarDuct()
  const wall=new BufferGeometry().setFromPoints(points)
  wall.setIndex(index.slice())
  wall.computeVertexNormals()
  s.put(wall,s.membrane(0xd48b72,.73,1,.34,{
    color:`
      float v=abs(fleck(P*.036+vec3(.073*b,.092*g,.061*a))-.46);
      color=mix(color,vec3(.42,.044,.047),.58*(1.-smoothstep(.012,.054,v)));
      color*=.67+.39*rim+.27*b;
    `,
  }))
  const radius=liningRadius(point(0,0,1))
  return {origin:point(0,0,0),target:point(0,0,radius-6),span:143,yaw:Math.PI}
}

export function lining(s:Slide,kind:'csf'|'mouth'|'bronchus'){
  const oral=kind==='mouth'
  const column=kind==='bronchus'
  const cells=cellular(s,210,oral?0xd88467:column?0xcd8167:0x9b8caf,.86,4)
  const nucleus=s.group(210,s.membrane(0x7f475e,.21),new SphereGeometry(1,15,12))
  const width=oral?18:column?7:10
  const height=oral?3:column?13:6
  const layers=oral?3:1
  const rows=oral?4:11
  for(let j=0;j<layers;j++)for(let k=0;k<rows;k++)for(let i=-8;i<=8;i++){
    const n=cells.mesh.count
    const x=width*(i+.45*((k+j)%2)),z=-k*width
    const y=-height*(1+j*1.96)+.39*Math.sin(.32*x+.28*z)
    const half=.53*width
    cells.add(x,y,z,half,height,half,0,0,.026*Math.sin(n))
    const r=oral?1.6:2.27
    nucleus.add(x,y+height*(scatter(n+339)-.53),z+.27*width,r,r*(column?1.67:.87),r*.72)
  }
  if(!oral){
    const hair=s.membrane(column?0xe4ae89:0xbaabdc,.1,.91,2.8,{
      vertex:`
        float t=.43*p.x+.31*p.z;
        float tip=position.y+.5;
        p.x+=tip*tip*(.75+.63*sin(t));
        p.z+=tip*tip*.54*sin(.94*t);
      `,
    })
    const cilia=s.group(17*rows*54,hair,new CylinderGeometry(.092,.124,1,6,4))
    for(let i=-8;i<=8;i++)for(let k=0;k<rows;k++)for(let j=0;j<54;j++){
      const n=cilia.mesh.count
      const x=width*(i+.45*(k%2)+.79*(scatter(n+195)-.5))
      const z=width*(-k+.78*(scatter(n+579)-.5))
      const h=(column?6.9:8.8)*(.87+.23*scatter(n+98))
      cilia.add(x,h*.5-1.5,z,1,h,1,.1*Math.sin(n),0,.081*Math.cos(n))
    }
  }
  return {origin:point(0,column?-4:1,1),target:point(0,oral?4:column?9:11,1),span:oral?76:56,pitch:.21}
}
