import { CapsuleGeometry,Mesh,ShaderMaterial,Vector3 } from 'three'
import type { Swallowed } from '../../simulation/exposure/intake.ts'
import { projectTissue,respiratoryPose } from '../heart/motion.ts'
import { ease } from '../atlas/journey.ts'
import type { gastric } from './pour.ts'
import { noise } from '../texture.ts'
import type { Digestive } from './trace.ts'

type Pool=ReturnType<typeof gastric>
const reach=.0051

// Fit the long axis to both shoulders of the capsule on a curved path.
function bend(curve:Digestive['swallow'],at:number,p:Vector3,axis:Vector3,next:Vector3) {
  const span=Math.min(at,1-at,reach/curve.getLength())
  if(span<=1e-6){
    curve.getTangentAt(at,axis)
    return
  }
  curve.getPointAt(at-span,next)
  curve.getPointAt(at+span,axis)
  p.multiplyScalar(.56).addScaledVector(next,.22).addScaledVector(axis,.22)
  axis.sub(next).normalize()
}

export function locate(a:Digestive,d:Swallowed,pool:Pool,p:Vector3,axis:Vector3,next:Vector3) {
  const {transit,serving}=d
  const bowel=a.sweep?.travel(pool.distention)??a.intestine
  if(transit<0) {
    a.swallow.getPointAt(d.position,p)
    bend(a.swallow,d.position,p,axis,next)
    return
  }
  const fall=serving.pourSeconds
  if(transit<fall) {
    pool.inlet.getPoint(transit/fall,p)
    pool.inlet.getTangent(transit/fall,axis)
    return
  }
  const t=ease(d.gate,.6,1)
  if(t<1) {
    const drift=.036*Math.sin(Math.log1p(transit)*2)
    const at=.53+drift+(.47-drift)*t
    pool.route.getPoint(at,p)
    pool.route.getTangent(at,next)
    p.y+=(Math.min(p.y,pool.level-.007)-p.y)*(1-ease(t,.03,.55))
    const settle=ease(transit,fall,fall+.76)
    p.lerp(pool.inlet.v3,1-settle)
    pool.inlet.getTangent(1,axis).lerp(next,settle).normalize()
    const remaining=p.distanceTo(bowel.getPoint(0,next))
    if(t>.84&&remaining<reach)axis.lerp(bowel.getTangent(0,next),.5*(1-ease(remaining,0,reach))).normalize()
    return
  }
  const front=a.capacity.distance(d.moved,pool.distention)
  const u=Math.min(front,bowel.getUtoTmapping(d.intestinal,0))
  bowel.getPoint(u,p)
  if(u<front)bend(bowel,d.intestinal,p,axis,next)
  else bowel.getTangent(u,axis)
  const cleared=p.distanceTo(bowel.getPoint(0,next))
  if(cleared<reach)axis.lerp(pool.route.getTangent(1,next),.5*(1-ease(cleared,0,reach))).normalize()
}

export function tablet(a:Digestive,pose=respiratoryPose()) {
  const shape=new CapsuleGeometry(1,.95,13,32)
  const material=new ShaderMaterial({
    uniforms:{...pose.uniforms,gel:{value:0},opacity:{value:1},erosion:{value:0}},transparent:true,depthTest:false,depthWrite:false,
    vertexShader:`${projectTissue}
      varying vec3 P,N;
      void main(){
        P=position;
        N=normalMatrix*normal;
        gl_Position=projectTissue(P);
      }`,
    fragmentShader:noise+`varying vec3 P,N;uniform float gel,opacity,erosion;
      void main(){
        float grain=fleck(P*23.);
        float seam=1.-smoothstep(.012,.065,abs(P.y));
        float dissolved=erosion*smoothstep(.41,.75,fleck(6.7*P)+grain*.19);
        float seamLoss=gel*smoothstep(.025,.36,erosion)*(.28+grain*.18);
        if(dissolved>.76||abs(P.y)<seamLoss)discard;
        vec3 n=gradient(normalize(N),grain*(.19-.17*gel)+dissolved*.23);
        vec3 pigment=mix(vec3(.83,.72,.51),vec3(.95,.91,.86),grain);
        if(P.y>0.)pigment=mix(pigment,vec3(.69,.189,.081),gel);
        pigment=mix(pigment,vec3(.97,.74,.48),dissolved);
        vec3 ink=pigment*(.61+.47*dot(n,normalize(vec3(-.57,.67,.48))))*(1.-.32*seam);
        gl_FragColor=vec4(ink+.63*highlight(n),opacity);
      }`,
  })
  const mesh=new Mesh(shape,material)
  mesh.renderOrder=2.6
  const up=new Vector3(0,1,0),tangent=new Vector3()
  const next=new Vector3()
  function set(d:Swallowed|undefined,alpha:number,pool?:Pool) {
    mesh.visible=!!d&&!d.liquid&&d.solidity>.011&&d.seconds>.63&&alpha>.001
    if(!mesh.visible||!d||!pool)return
    const t=d.seconds
    locate(a,d,pool,mesh.position,tangent,next)
    mesh.quaternion.setFromUnitVectors(up,tangent)
    mesh.scale.set(.00338,d.capsule?.00529:.00434,d.capsule?.00338:.00241).multiplyScalar(Math.cbrt(d.solidity))
    material.uniforms.gel.value=Number(d.capsule)
    material.uniforms.erosion.value=1-d.solidity
    material.uniforms.opacity.value=.97*alpha*ease(t,.63,.81)*ease(d.solidity,.011,.081)
  }
  return {group:mesh,set,dispose(){shape.dispose();material.dispose()}}
}
