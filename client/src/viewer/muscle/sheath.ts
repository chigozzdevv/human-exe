import { CatmullRomCurve3, InstancedMesh, Mesh, Object3D, ShaderMaterial, SphereGeometry, TubeGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { noise } from '../texture.ts'
import { scatter,seed } from '../flow/particles.ts'
import { ease } from '../atlas/journey.ts'
import type { Bed } from './bed.ts'

const texture=`
  varying vec3 p,n;
  varying float light;
  uniform float alpha;
  void main(){
    float chromatin=fleck(p*5.);
    float fine=fleck(p*11.32);
    float threads=fleck(p*vec3(3.9,.37,4.52));
    vec3 norm=gradient(normalize(n),.36*chromatin+.23*fine+.52*threads);
    float fresnel=pow(1.-abs(norm.z),1.41);
    float key=dot(norm,normalize(vec3(-.53,.71,.513)));
    float shine=highlight(norm);
    #ifdef NUCLEI
    vec3 base=mix(vec3(.108,.036,.093),vec3(.51,.246,.29),.54*chromatin+.26*fine+.18*threads);
    base+=.16*fresnel*vec3(.62,.36,.44);
    float opacity=.72+.27*fresnel;
    #else
    vec3 base=mix(vec3(.31,.15,.14),vec3(.74,.49,.368),.63*threads+.25*chromatin+.09*fine);
    float opacity=.25+.33*fresnel;
    #endif
    vec3 col=base*(.675+.42*key)+shine*.64;
    gl_FragColor=vec4(col,alpha*opacity*light);
  }`

export function sheath(bed:Bed){
  const alpha={value:0}
  const columns=bed.channels.filter(c=>c.path.points[0].z===0)
  const count=18*columns.length
  const nuclei=new InstancedMesh(new SphereGeometry(1,16,11),new ShaderMaterial({
    uniforms:{alpha},transparent:true,depthWrite:false,defines:{NUCLEI:1},
    vertexShader:`
      varying vec3 p,n;
      varying float light;
      void main(){
        vec3 scale=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        n=normalMatrix*mat3(instanceMatrix)*(normal/(scale*scale));
        p=(instanceMatrix*vec4(position,1.)).xyz;
        light=.94-.43*smoothstep(120.,362.,abs(p.x));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:noise+texture,
  }),count)
  const pose=new Object3D(),tangent=new Vector3(),normal=new Vector3(),axis=new Vector3(0,1,0)
  let i=0
  for(const {radius,path}of columns)for(let k=0;k<18;k++){
    const t=(k+.5+.44*(scatter(i+2)-.5))/18
    path.getPointAt(t,pose.position)
    path.getTangentAt(t,tangent)
    pose.quaternion.setFromUnitVectors(axis,tangent)
    pose.rotateY(6.283185*seed(i+9))
    normal.set(1,0,0).applyQuaternion(pose.quaternion)
    pose.position.addScaledVector(normal,radius+.51)
    pose.scale.set(.61,3.8+1.2*scatter(i+14),1.39+.39*scatter(i))
    pose.updateMatrix()
    nuclei.setMatrixAt(i++,pose.matrix)
  }
  const lines=Array.from({length:74},(_,j)=>{
    const side=j%2?-1:1
    const depth=seed(j+41)*10.2-4.7
    const t=j*1.37
    const d=6.25+scatter(3*j+11)*1.43
    const paths=Array.from({length:25},(_,k)=>{
      const y=(k-12)*8.4
      const axis=bed.core.path
      const x=axis.getPointAt(.5-y/axis.getLength()).x*.49
      return new Vector3(side*(d+.35*Math.sin(y*.17+t)+.25*Math.sin(y*.32+.56*t))+x,y,
        depth+.97*Math.cos(y*.058+t)+.27*Math.sin(y*.163+3*t))
    })
    return new TubeGeometry(new CatmullRomCurve3(paths),82,.045+.079*scatter(j+51),5,false)
  })
  const strands=new Mesh(mergeGeometries(lines),new ShaderMaterial({
    uniforms:{alpha},transparent:true,depthWrite:false,
    vertexShader:`
      varying vec3 p,n;
      varying float light;
      void main(){
        n=normalMatrix*normal;
        p=position;
        light=(1.-smoothstep(59.,100.,abs(p.y)))*(.54+.46*smoothstep(-4.,3.,p.z));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:noise+texture,
  }))
  for(const line of lines)line.dispose()
  nuclei.renderOrder=3
  strands.renderOrder=3
  return {nuclei,strands,update(span:number){
    alpha.value=1-ease(span,176,680)
    nuclei.visible=span<680
    strands.visible=span<244
  },dispose(){
    nuclei.dispose()
    for(const mesh of [nuclei,strands]){mesh.material.dispose();mesh.geometry.dispose()}
  }}
}
