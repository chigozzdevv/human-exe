import { DynamicDrawUsage,InstancedMesh,Matrix4,ShaderMaterial,SphereGeometry,Vector3 } from 'three'
import type { Swallowed } from '../../simulation/exposure/intake.ts'
import { ease } from '../atlas/journey.ts'
import { scatter,seed } from '../flow/particles.ts'
import { projectTissue,type RespiratoryPose } from '../heart/motion.ts'
import { noise } from '../texture.ts'
import { locate } from './tablet.ts'
import type { gastric } from './pour.ts'
import { type Digestive,lumen } from './trace.ts'

type Pool=ReturnType<typeof gastric>
const count=384
const gate=.35
export function releasePath(a:Digestive,d:Swallowed,pool:Pool) {
  const origin=new Vector3()
  locate(a,d,pool,origin,new Vector3(),new Vector3())
  const reach=Math.min(a.capacity.distance(d.moved,pool.distention),(a.villus.station-36)/240)
  return (t:number,p:Vector3,radius=0,angle=0)=>{
    if(t<gate){
      const u=t/gate
      pool.route.getPoint(.53+.47*u,p)
      p.lerp(origin,1-ease(u,0,.46))
      const r=.0034*radius*Math.sin(Math.PI*u)
      p.x+=r*Math.cos(angle)
      p.y+=r*Math.sin(angle)
      return p
    }
    const u=(t-gate)/(1-gate)
    return lumen(a,pool.distention,u*reach,angle,.49*radius*ease(u,0,.08),p)
  }
}

export function granules(a:Digestive,pose:RespiratoryPose) {
  const shape=new SphereGeometry(1,12,9)
  const material=new ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,
    uniforms:{...pose.uniforms,opacity:{value:0}},
    vertexShader:`${projectTissue}
      varying vec3 P,N;
      void main(){
        P=position;
        N=normalMatrix*normal;
        gl_Position=projectTissue((instanceMatrix*vec4(P,1.)).xyz);
      }`,
    fragmentShader:noise+`
      uniform float opacity;
      varying vec3 P,N;
      void main(){
        float grain=fleck(14.*P);
        vec3 n=gradient(normalize(N),grain*.116);
        vec3 glaze=mix(vec3(.79,.48,.13),vec3(1.,.94,.66),.47+.4*grain);
        float up=dot(n,normalize(vec3(-.51,.57,.68)));
        vec3 albedo=glaze*(.73+.42*up);
        gl_FragColor=vec4(albedo+.64*highlight(n),opacity);
      }`
  })
  const mesh=new InstancedMesh(shape,material,count)
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.frustumCulled=false
  mesh.visible=false
  mesh.renderOrder=2.7
  const matrix=new Matrix4(),p=new Vector3()
  function release(d:Swallowed,pool:Pool,alpha:number,time:number){
    mesh.visible=false
    const coat=d.coating
    if(!coat||d.transit<=0||alpha<.001||coat.pellets<=0)return
    const path=releasePath(a,d,pool)
    const released=1-d.solidity
    const streamed=Math.min(.092*d.solidity,.86*released)
    material.uniforms.opacity.value=.99*alpha*ease(d.transit,0,.54)
    mesh.count=0
    // Stable dose fractions let the same granule cross the outlet on a replay or reverse seek.
    for(let i=0;i<count;i++){
      const amount=seed(i)
      const age=released-amount
      if(age<=-streamed||age>=coat.pellets)continue
      const t=age<0?gate*(1+age/streamed):gate+(1-gate)*age/coat.pellets
      const angle=2.4*i+time*.62
      path(t,p,Math.sqrt(scatter(i+15)),angle)
      const erosion=1-ease(t,.78,.998)*ease(coat.dissolved,0,.007)
      const r=(.00049+.000189*scatter(i))*Math.cbrt(erosion*ease(t,.011,.149))
      if(r<.000046)continue
      mesh.setMatrixAt(mesh.count++,matrix.makeScale(r,r,r).setPosition(p))
    }
    mesh.visible=mesh.count>0
    mesh.instanceMatrix.needsUpdate=true
  }
  return {mesh,release,dispose(){mesh.dispose();shape.dispose();material.dispose()}}
}
