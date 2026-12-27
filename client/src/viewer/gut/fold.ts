import {
  InstancedBufferAttribute, InstancedMesh, Mesh, ShaderMaterial, TubeGeometry, Vector3,
  type OrthographicCamera,
} from 'three'
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js'
import { ease } from '../atlas/journey.ts'
import { projectTissue, type RespiratoryPose } from '../heart/motion.ts'
import { noise } from '../texture.ts'
import type { Digestive } from './trace.ts'
import { registerVillus } from './site.ts'
import { connections } from './return.ts'
import type { VascularModel } from '../flow/routes.ts'
import { stratum } from './mucosa.ts'
import { lining } from './lining.ts'

function microvessels(tap:ReturnType<typeof registerVillus>,pose:RespiratoryPose){
  const {into,out,duct,wall}=connections(tap)
  wall.dispose()
  const colors=[[.83,.21,.15],[.71,.132,.164],[.31,.68,.49]]
  const alpha={value:0}
  const ratio={value:1}
  const paths=[into,out,duct,new TubeGeometry(tap.capillary,146,5.65,11)]
  const meshes=paths.map((g,i)=>{
    const mat=new ShaderMaterial({
      transparent:true,depthWrite:false,
      uniforms:{...pose.uniforms,alpha,ratio,pigment:{value:colors[[0,1,2,0][i]]}},
      vertexShader:projectTissue+`
        varying vec3 N,P;
        void main(){
          N=normalMatrix*normal;
          P=position;
          gl_Position=projectTissue(P);
        }`,
      fragmentShader:noise+`
        varying vec3 N,P;
        uniform float alpha,ratio;
        uniform vec3 pigment;
        void main(){
          float a=fleck(P*.037),f=fleck(P*.18);
          float seam=1.-smoothstep(.019,.068,abs(a-.52));
          vec3 n=gradient(normalize(N),.16*seam+.17*f);
          float light=.59+.48*dot(n,normalize(vec3(-.3,.78,.64)));
          float rim=pow(1.-abs(n.z),1.62);
          vec3 ink=pigment*light*(.85+.25*f+.18*seam)+.25*highlight(n)+.26*rim*pigment;
          float vicinity=1.-smoothstep(.31,.91,abs(.5-gl_FragCoord.z)*ratio);
          gl_FragColor=linearToOutputTexel(sRGBTransferEOTF(vec4(ink,vicinity*alpha*(.51+.46*rim))));
        }`,
    })
    const mesh=new Mesh(g,mat)
    mesh.matrix.copy(tap.world)
    mesh.matrixAutoUpdate=false
    mesh.renderOrder=6
    return mesh
  })
  const center=new Vector3(),start=new Vector3(),end=new Vector3(),v=new Vector3()
  function update(camera:OrthographicCamera,value:number) {
    const span=camera.top-camera.bottom
    const range=(camera.far-camera.near)*.5
    pose.point(tap.vein.stations[0].p,end).project(camera)
    pose.point(v.set(0,0,0).applyMatrix4(tap.world),start).project(camera)
    center.lerpVectors(start,end,.5)
    const visible=1-ease(Math.max(Math.abs(center.x),Math.abs(center.y)),.94,1.5)
    const beneath=ease(-start.z*range,.00008,.00055)
    ratio.value=2*range/span
    alpha.value=value*visible*beneath*(1-ease(span,.009,.024))
    for(const m of meshes)m.visible=alpha.value>.002
    return meshes[0].visible
  }
  return {meshes,alpha,update,dispose(){
    for(const m of meshes){m.material.dispose();m.geometry.dispose()}
  }}
}

export function villi(tract:Digestive,pose:RespiratoryPose,vessels:VascularModel){
  const bed=microvessels(registerVillus(tract,vessels),pose)
  const field=lining(tract)
  const material=new ShaderMaterial({
    transparent:true,depthTest:true,depthWrite:true,
    uniforms:{...pose.uniforms,fade:{value:0}},
    vertexShader:projectTissue+`
      attribute float zone;
      varying vec3 local,n;
      varying float height,glow,weight;
      void main(){
        local=position;
        height=position.y;
        weight=zone;
        vec4 coord=instanceMatrix*vec4(position,1.);
        mat3 basis=mat3(instanceMatrix);
        vec3 scale=vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
        n=normalMatrix*normalize(basis*(normal/scale));
        glow=fract(0.61803399*float(gl_InstanceID));
        gl_Position=projectTissue(coord.xyz);
      }`,
    fragmentShader:noise+`
      varying vec3 local,n;
      varying float height,glow,weight;
      uniform float fade;
      void main(){
        vec3 N=normalize(n);
        float pattern=fleck(local*.043+glow*7.36);
        float grain=fleck(local*.174+glow);
        float relief=smoothstep(-34.,506.,height);
        N=gradient(N,.49*pattern+.22*grain);
        float shine=highlight(N);
        float shade=.57+.44*max(0.,dot(N,normalize(vec3(-.44,.65,.61))));
        vec3 surface=mix(vec3(.38,.074,.094),vec3(.99,.614,.428),
          .34*pattern+.11*grain+.19*glow+.18*relief);
        float rim=pow(1.-abs(N.z),2.);
        vec3 ink=surface*shade*(.41+.76*relief)+vec3(.22,.066,.024)*rim+.67*shine;
        gl_FragColor=linearToOutputTexel(sRGBTransferEOTF(vec4(ink,fade*weight*smoothstep(-75.,55.,height))));
      }`,
  })
  const surface=new ParametricGeometry(stratum,11,13)
  const mask=Float32Array.from(field.roots,r=>1-ease(r.r,2210,4790))
  surface.setAttribute('zone',new InstancedBufferAttribute(mask,1))
  const patch=new InstancedMesh(surface,material,field.count)
  patch.renderOrder=4
  patch.frustumCulled=false
  let last=-1
  const point=new Vector3()
  function update(camera:OrthographicCamera,t:number,value:number) {
    const span=camera.top-camera.bottom
    const p=pose.point(tract.villus.inner,point).project(camera)
    const inside=1-ease(-p.z*(camera.far-camera.near)*.5,.00008,.00071)
    const visible=1-ease(Math.max(Math.abs(p.x),Math.abs(p.y)),.68,1.1)
    const shown=bed.update(camera,value)
    material.uniforms.fade.value=value*visible*inside*(1-ease(span,.0039,.0118))
    patch.visible=material.uniforms.fade.value>.002
    if(!patch.visible||t===last)return shown||patch.visible
    field.move(t,(i,m)=>patch.setMatrixAt(i,m))
    patch.instanceMatrix.needsUpdate=true
    last=t
    return true
  }
  return {objects:[patch,...bed.meshes],perfusion:bed.alpha,update,dispose(){bed.dispose();patch.geometry.dispose();patch.dispose();material.dispose()}}
}
