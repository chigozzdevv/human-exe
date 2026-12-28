import { SphereGeometry,type OrthographicCamera,type Vector3,type WebGLRenderer,type WebGLRenderTarget } from 'three'
import { scatter, seed, fraction } from '../flow/particles.ts'
import { parcelField,sampleLumen } from '../flow/volume.ts'
import { point,type Slide } from '../micro/slide.ts'
import type { Surface } from '../../simulation/surface.ts'
import { ridge } from './layers.ts'

export function gland(s:Slide){
  const count=207,radius=20,steps=455,sides=14
  const fluid=parcelField(count,radius),microns={value:1}
  const duct=s.membrane(0xffbb82,.17,.49,.067)
  const luminal=s.membrane(0x82c4ca,.16,.23,.04,{
    library:sampleLumen+'\nuniform float microns;',
    color:`float moving=suspended(microns,0.).x;
      color=mix(color,vec3(.45,.90,1.),.84*moving);`,
    opacity:'opacity+.57*moving'
  })
  Object.assign(luminal.uniforms,fluid.uniforms,{microns})
  const secretory=s.membrane(0xf79f85,.12,.66,.041)
  const coil=Array.from({length:284},(_,i)=>{
    const t=i/283
    const u=t*4*Math.PI+.53
    const v=t*17*Math.PI
    const r=161+78*Math.sin(v)+31*Math.sin(u*4)
    return point(-1605+t*481+58*Math.cos(v),r*Math.cos(u),79+r*Math.sin(u))
  })
  const path=[...coil,point(-994,134,134),point(-940,31,126),
    ...Array.from({length:104},(_,i)=>{
      const x=-895+i*884/103
      const f=x<-195?(x+212)*.011:x*.144
      return point(x,Math.sin(f)*(x<-195?32:16),100+17*Math.cos(f))
    }),point(0,0,116),point(ridge(0,116)+4,0,116)]
  const tube=s.line(path,radius,luminal,steps,sides),tubule=tube.path
  s.line(coil,37,secretory,342)
  s.line(path.slice(283),28,duct,186)
  const cells=s.group(2790,s.membrane(0xffffff,.11,.68,.076),new SphereGeometry(1,9,6))
  const nuclei=s.group(2790,s.membrane(0x8b4368,.18,1,.081),new SphereGeometry(1,7,5))
  const p=point(),n=point(),axis=point(),up=point(0,1),cross=point()
  for(let i=0;i<341;i++) {
    tubule.getPointAt(i/341,p)
    tubule.getTangentAt(i/341,axis)
    up.addScaledVector(axis,-axis.dot(up)).normalize()
    cross.crossVectors(axis,up)
    const glandular=p.x<-1010
    const r=glandular?31:23
    for(let j=0;j<8;j++){
      const a=(j+.35*seed(i))*Math.PI/4
      n.copy(p).addScaledVector(up,r*Math.cos(a)).addScaledVector(cross,r*Math.sin(a))
      cells.add(n.x,n.y,n.z,r*.38,r*.34,r*.38,a,a*.91,i*.063,glandular?(j%4?0xf3b2a4:0xe27c84):0xf6b880)
      nuclei.add(n.x,n.y,n.z+4,3.1,4.1,3.9)
    }
  }
  const rings=tubule.getSpacedPoints(steps)
  const vertices=tube.mesh.geometry.getAttribute('position')
  const a=point(),b=point()
  const drops=s.group(27,s.membrane(0xc6f4ff,.008,.51,.018))
  const tips=s.group(27,s.membrane(0xf4ffff,.012,.82,.013))
  function carried(v:Pick<Surface,'released'|'sweat'>,emit:(p:Vector3,diameter:number,strength:number)=>void){
    const speed=Math.min(1,(v.sweat??0)/2450)
    const phase=(v.released??0)*.031
    if(speed>0)for(let i=0;i<count;i++){
      const t=fraction(scatter(i)+phase)*steps,j=Math.floor(t),u=t-j
      const start=j*(sides+1)+i%sides
      a.fromBufferAttribute(vertices,start)
      b.fromBufferAttribute(vertices,start+sides+1)
      p.lerpVectors(rings[j],rings[j+1],u).lerp(a.lerp(b,u),.3)
      emit(p,15,Math.min(1,.22+speed)*seed(i)**.4)
    }
    return {phase,speed}
  }
  function draw(v:Surface,renderer:WebGLRenderer,camera:OrthographicCamera,out:WebGLRenderTarget|null) {
    microns.value=camera.far-camera.near
    fluid.begin()
    const {phase,speed}=carried(v,(p,d,w)=>fluid.add(p,d,radius,w,0,0))
    fluid.resolve(renderer,camera,out)
    drops.reset()
    tips.reset()
    if(speed>0){
      for(let i=0;i<21;i++) {
        const r=(i?27+41*seed(i):117)*Math.cbrt(fraction(phase+seed(i)*.46))*speed**.24
        const y=i?(scatter(i+32)-.5)*3740:0
        const z=i?scatter(i+95)*968-621:116
        const x=ridge(y,z)+r*.22
        drops.add(x,y,z,r*.82,r,r*.96,.1,.1,i*.03)
        tips.add(x+r*.3,y+r*.43,z+r*.79,r*.05,r*.118,r*.083)
      }
    }
  }
  return {draw,tube,carried,dispose:fluid.dispose}
}
