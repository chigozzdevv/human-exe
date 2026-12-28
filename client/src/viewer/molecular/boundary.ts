import { Group,PlaneGeometry,SphereGeometry,type Vector3 } from 'three'
import { scatter } from '../flow/particles.ts'
import type { Slide } from '../micro/slide.ts'

export function leafletField(s:Slide,trace:Vector3[],offset:number){
  const group=new Group()
  group.position.y=offset
  s.scene.add(group)
  const tint=s.membrane(0xffffff,.126,1,.22,{
    color:'color+=vec3(.095,.036,.011)*b+.045*rim;',
  })
  const heads=s.group(2000,tint,new SphereGeometry(1,9,6))
  const inner=s.membrane(0xb56646,.24,1,.41)
  const tails=s.group(4000,inner,new SphereGeometry(1,6,4))
  group.add(heads.mesh,tails.mesh)
  const immersed=trace.filter(p=>Math.abs(p.y-offset)<25)
  const cutoff=Math.max(0,...immersed.map(p=>p.z))
  const grid=new Map<number,Vector3[]>()
  const hash=(a:number,b:number)=>a*512+b
  for(const p of immersed){
    const x=Math.round(p.x/10),z=Math.round(p.z/10)
    for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
      const k=hash(x+i,z+j)
      if(!grid.has(k))grid.set(k,[])
      grid.get(k)!.push(p)
    }
  }
  const layer=(x:number,z:number)=>1.3*Math.sin(.074*x+.113*z)+.87*Math.sin(.114*x-.049*z)
  for(let i=-22;i<=22;i++)for(let j=-15;j<=6;j++){
    const k=(i+22)*22+j+15
    const x=7.66*(i+(j%2)*.5)+.98*scatter(k+612)
    const z=6.65*j+1.24*scatter(k)
    if(z>Math.min(cutoff,Math.abs(x)*.34-10))continue
    const near=grid.get(hash(Math.round(x/10),Math.round(z/10)))
    if(near?.some(p=>(p.x-x)**2+(p.z-z)**2<54))continue
    for(const face of [-1,1]){
      const wobble=scatter(k+271)*.17-.086
      const y=layer(x,z)+face*(18.7+wobble*8)
      const color=face>0?0xf3b17b:0xcd7f60
      heads.add(x,y,z,3.59,3.22,3.53,.16,k,wobble,color)
      for(const side of [-1,1])tails.add(x+side*1.78,y-face*10.07,z,1.72,8.81,1.76,wobble,.06,.064*side)
    }
  }
  const membrane=s.membrane(0xac533d,.21,1,.057,{
    color:`
      float side=abs(P.y);
      float contour=smoothstep(12.,18.,side);
      float stripes=.8+.13*sin(.83*P.x+b*6.)+.07*g;
      color*=stripes*(.72+.73*contour);
      color+=vec3(.21,.13,.069)*contour;
    `,
  })
  const band=new PlaneGeometry(3200,42,140,7)
  const points=band.attributes.position
  for(let i=0;i<points.count;i++){
    const x=points.getX(i)
    points.setY(i,points.getY(i)+16*Math.sin(x*.009)+layer(x,-149))
  }
  band.computeVertexNormals()
  const wall=s.put(band,membrane)
  wall.position.z=-149
  group.add(wall)
  return (span:number)=>{
    group.visible=span>18||Math.abs(offset)<26
    wall.visible=span>60
    heads.mesh.visible=tails.mesh.visible=span<980
  }
}
