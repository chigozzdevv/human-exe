import { dynamicNormals } from '../normals.ts'
import { BufferAttribute,BufferGeometry,DynamicDrawUsage,Vector3 } from 'three'
import { seed } from '../flow/particles.ts'
import { corticalCells as count,cellDepth } from '../flow/transit.ts'
import type { Sample } from '../flow/plexus.ts'
import type { Slide } from './slide.ts'

const rings=30,sides=32

export function corpuscles(s:Slide,sample:Sample) {
  const {x,y,stations,site}=sample
  const axis=x.clone().cross(y)
  const material=s.membrane(0xc21732,.13,1,2.8,{
    common:'uniform vec3 axis,origin;',
    fragment:'if(abs(dot(P-origin,axis))>20.)discard;',
    color:`
      float edge=pow(1.-abs(n.z),1.6);
      color*=vec3(1.16,.75,.87);
      color+=vec3(.21,.012,.023)*edge+vec3(.23,.14,.076)*gleam;
      color+=vec3(.066,.002,.004)*fleck(7.1*P);
    `,
  })
  material.uniforms.axis={value:axis}
  material.uniforms.origin={value:site}
  const geometry=new BufferGeometry()
  const positions=new BufferAttribute(new Float32Array(3*count*(rings+1)*sides),3).setUsage(DynamicDrawUsage)
  geometry.setAttribute('position',positions)
  const index:number[]=[]
  for(let i=0;i<count;i++)for(let j=0;j<rings;j++)for(let k=0;k<sides;k++){
    const a=(i*(rings+1)+j)*sides,b=a+k,c=a+(k+1)%sides
    index.push(b,b+sides,c,c,b+sides,c+sides)
  }
  geometry.setIndex(index)
  const refresh=dynamicNormals(geometry)
  const mesh=s.put(geometry,material)
  mesh.frustumCulled=false
  const angles=Array.from({length:sides},(_,k)=>({x:Math.cos(k*2*Math.PI/sides),y:Math.sin(k*2*Math.PI/sides)}))
  const profile=Array.from({length:rings+1},(_,j)=>{
    const a=Math.PI*j/rings,r=Math.sin(a)
    return {r,h:Math.cos(a)*(.65+.56*r*r),curve:1.52*(.47-r*r)}
  })
  const center=new Vector3(),p=new Vector3()
  function at(h:number) {
    const t=Math.min(stations.length-1,Math.max(0,2*h+40))
    const i=Math.min(stations.length-2,Math.floor(t))
    const a=stations[i],b=stations[i+1]
    center.lerpVectors(a.center,b.center,t-i).addScaledVector(axis,h-(t-40)*.5)
    return a.radius+(b.radius-a.radius)*(t-i)
  }
  function update(clock:number) {
    let vertex=0
    for(let i=0;i<count;i++) {
      const h=cellDepth(i,clock)
      const span=Math.min(3.54,6.7/at(h))
      const turn=seed(i)*Math.PI*2+clock*.76
      const cos=Math.cos(turn),sin=Math.sin(turn)
      for(const profilePoint of profile) {
        const {h:z,r,curve}=profilePoint
        const radius=at(h+span*z+curve)
        const width=Math.min(2.48,radius*.888)*r
        const offset=.046*radius*(.6+z*.37)
        for(const a of angles) {
          const shift=a.x*cos+a.y*sin
          const d=width*(1+.042*shift*(1-z))
          p.copy(center).addScaledVector(x,a.x*d+offset*cos).addScaledVector(y,a.y*d+offset*sin)
          p.toArray(positions.array,3*vertex++)
        }
      }
    }
    positions.needsUpdate=true
    refresh()
  }
  update(0)
  return {update,positions,axis,count}
}
