import { CapsuleGeometry,Matrix4,Mesh,Quaternion,Ray,ShaderMaterial,Triangle,Vector3 } from 'three'
import type { Swallowed } from '../../simulation/exposure/intake.ts'
import { projectTissue,respiratoryPose } from '../heart/motion.ts'
import { ease } from '../atlas/journey.ts'
import type { gastric } from './pour.ts'
import { noise } from '../texture.ts'
import type { Digestive } from './trace.ts'

type Pool=ReturnType<typeof gastric>
const reach=.0051
const shaft=.95

function clearance(a:Digestive) {
  const {axis,groups,positions,storage,sweep}=a
  const vertices=new Map<number,Vector3>(),faces:Triangle[]=[]
  function vertex(i:number){
    if(!vertices.has(i))vertices.set(i,new Vector3())
    return vertices.get(i)!
  }
  for(const wall of [groups[1],groups[2]])for(let i=0;i<wall.length;i+=3){
    const s=axis.getW(wall[i])
    if(s>=31&&s<=43)faces.push(new Triangle(vertex(wall[i]),vertex(wall[i+1]),vertex(wall[i+2])))
  }
  const up=new Vector3(0,1,0),rotation=new Quaternion(),scale=new Vector3()
  const inverse=new Matrix4(),shift=new Vector3(),q=new Vector3(),axisPoint=new Vector3()
  const lower=new Vector3(),upper=new Vector3(),ray=new Ray(lower,up),tilt=new Vector3()
  let depth=0
  function push(center:Vector3){
    q.subVectors(center,q)
    const r=q.length()
    if(r>=1.01||r===0)return
    depth=Math.max(depth,1.01-r)
    q.multiplyScalar(1.01/r-1)
    tilt.addScaledVector(q,.75*(center.y-shift.y))
    shift.add(q)
    lower.add(q)
    upper.add(q)
  }
  function edge(x:Vector3,y:Vector3){
    if(ray.distanceSqToSegment(x,y,axisPoint,q)<1.01**2&&axisPoint.y<=upper.y)push(axisPoint)
  }
  function project(p:Vector3,fill:number){
    inverse.compose(p,rotation,scale).invert()
    for(const [i,v] of vertices){
      v.fromBufferAttribute(positions,i).addScaledVector(q.fromBufferAttribute(storage.offset,i),fill)
      sweep!.transform(v,axis.getW(i),fill,v).applyMatrix4(inverse)
    }
    // Project the capsule away from the moving lining in its own unscaled frame.
    shift.setScalar(0)
    tilt.setScalar(0)
    lower.set(0,-shaft/2,0)
    upper.set(0,shaft/2,0)
    for(let i=0;i<3;i++){
      depth=0
      for(const face of faces){
        if(Math.min(face.a.y,face.b.y,face.c.y)>upper.y+1.01||Math.max(face.a.y,face.b.y,face.c.y)<lower.y-1.01)continue
        face.closestPointToPoint(lower,q)
        push(lower)
        face.closestPointToPoint(upper,q)
        push(upper)
        edge(face.a,face.b)
        edge(face.b,face.c)
        edge(face.c,face.a)
      }
      if(depth<.002)break
    }
    p.add(shift.multiply(scale).applyQuaternion(rotation))
  }
  return (p:Vector3,tangent:Vector3,d:Swallowed,fill:number)=>{
    if(!sweep||d.solidity<=.011||d.gate<.65||p.distanceToSquared(a.intestine.points[0])>.04**2)return
    size(d,scale)
    const turns=24
    for(let turn=0;turn<turns;turn++){
      rotation.setFromUnitVectors(up,tangent)
      project(p,fill)
      if(depth<.002||turn===turns-1)break
      tangent.add(tilt.setY(0).clampLength(0,.5).applyQuaternion(rotation)).normalize()
    }
  }
}

function size(d:Swallowed,v:Vector3){
  return v.set(.00338,d.capsule?.00529:.00434,d.capsule?.00338:.00241).multiplyScalar(Math.cbrt(d.solidity))
}

const fits=new WeakMap<Digestive,ReturnType<typeof clearance>>()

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
  }else{
    const front=a.capacity.distance(d.moved,pool.distention)
    const u=Math.min(front,bowel.getUtoTmapping(d.intestinal,0))
    bowel.getPoint(u,p)
    if(u<front)bend(bowel,d.intestinal,p,axis,next)
    else bowel.getTangent(u,axis)
    const cleared=p.distanceTo(bowel.getPoint(0,next))
    if(cleared<reach)axis.lerp(pool.route.getTangent(1,next),.5*(1-ease(cleared,0,reach))).normalize()
  }
  if(!fits.has(a))fits.set(a,clearance(a))
  fits.get(a)!(p,axis,d,pool.distention)
}

export function tablet(a:Digestive,pose=respiratoryPose()) {
  const shape=new CapsuleGeometry(1,shaft,13,32)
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
    size(d,mesh.scale)
    material.uniforms.gel.value=Number(d.capsule)
    material.uniforms.erosion.value=1-d.solidity
    material.uniforms.opacity.value=.97*alpha*ease(t,.63,.81)*ease(d.solidity,.011,.081)
  }
  return {group:mesh,set,dispose(){shape.dispose();material.dispose()}}
}
