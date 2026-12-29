import { surfaceNormals } from '../normals.ts'
import {Group,Mesh,SphereGeometry,Vector3,type BufferGeometry} from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {lobules} from '../texture.ts'
import type {Slide} from '../micro/slide.ts'
import {scatter,seed} from '../flow/particles.ts'

export async function liverSection(data:ArrayBuffer){
  const {scene}=await new GLTFLoader().parseAsync(data,'')
  const {sections,anchor,samplingNm,radius,counts}=scene.userData
  if(sections?.[0]!==299||sections?.[1]!==319||anchor?.[0]!==15218||anchor?.[1]!==2132||
    samplingNm?.join()!=='16,16,50'||counts?.length!==21||radius!==4.24)
    throw Error('Unexpected liver reconstruction')
  const shapes=new Map<string,BufferGeometry>()
  for(const m of scene.children)if(m instanceof Mesh){
    shapes.set(m.name,m.geometry)
    surfaceNormals(m.geometry)
    for(const material of [m.material].flat())material.dispose()
  }
  const network=shapes.get('reticulum'),mitochondria=shapes.get('mitochondria')
  if(!network||!mitochondria)throw Error('Incomplete hepatocyte volume')
  const {position,normal}=network.attributes
  const location=new Vector3(),axis=new Vector3(),p=new Vector3(),n=new Vector3()
  let distance=.135
  for(let i=0;i<position.count;i++){
    p.fromBufferAttribute(position,i)
    if(p.lengthSq()>=distance**2||n.fromBufferAttribute(normal,i).z<.86)continue
    location.copy(p)
    axis.copy(n).normalize()
    distance=p.length()
  }
  if(!axis.lengthSq())throw Error('Missing exposed reticulum membrane')
  return {network,mitochondria,location,axis,radius:radius as number,dispose(){
    for(const g of shapes.values())g.dispose()
  }}
}
export type Hepatocyte=Awaited<ReturnType<typeof liverSection>>

export function reticulum(s:Slide,slice:Hepatocyte,origin:Vector3){
  const piece=new Group()
  piece.position.copy(origin)
  s.scene.add(piece)
  const anchor={value:slice.location}
  const clip={
    local:true,
    common:'uniform vec3 anchor; uniform vec3 axis;'+lobules,
    fragment:`
      float edge=length(P.xy)+.31*fleck(P*1.87)+.42*fleck(P*5.4);
      if(edge>4.17)discard;
      float entering=1.-smoothstep(4.6,19.,range);
      float exposure=entering*(1.-smoothstep(2.03,4.18,edge));
      float specific=1.-smoothstep(.045,.195,range);
    `,
  }
  const network=s.membrane(0x347472,.134,1,28,{
    ...clip,
    fragment:clip.fragment+`
      float dome=0.;
      float head=0.;
      float tinting=0.;
      if(specific>.001){
        vec3 local=P-anchor;
        vec3 tangent=normalize(cross(axis,vec3(0.,1.,0.)));
        vec3 u=vec3(dot(tangent,local),dot(cross(axis,tangent),local),dot(axis,local));
        vec3 lipid=septa(u*vec3(1196.,1196.,212.)+vec3(.15*fleck(783.*local)));
        dome=1.-smoothstep(.1,.584,lipid.y);
        head=dome*mix(.61,1.11,smoothstep(.02,.27,lipid.x));
        tinting=lipid.z;
      }
    `,
    normal:'gradient(normalize(N),specific*head)',
    color:`
      float depth=smoothstep(-1.,-.12,P.z);
      float local=length(P-anchor);
      color*=(1.14+.38*light)*(.52+.48*depth);
      color+=vec3(.034,.089,.082)*a*rim;
      color+=vec3(.29,.129,.031)*(1.-specific)*exp(-490.*local*local)+vec3(.03,.074,.067)*rim;
      vec3 layer=mix(vec3(.013,.058,.071),vec3(.116,.296,.219),tinting);
      color=mix(color,(.26+head*1.34)*layer*(.3+.99*light)+vec3(.28,.33,.37)*gleam,specific);
      color*=1.-specific*.59*exp(-36000.*local*local);
      color=mix(vec3(.222,.062,.053)*(.42+.7*light+.43*a),color,exposure);`,
  })
  const mito=s.membrane(0xcd5e3c,.21,1,5.61,{
    ...clip,
    color:`
      float stripe=sin(P.x*67.+fleck(P*3.7)*24.+6.6*sin(P.y*12.)+1.22*fleck(P*21.));
      color*=.88+.17*smoothstep(-.2,.7,stripe);
      color+=vec3(.212,.102,.04)*rim;
      color=mix(vec3(.222,.062,.053)*(.42+.7*light+.43*a),color,exposure);`,
  })
  network.uniforms.anchor=mito.uniforms.anchor=anchor
  network.uniforms.axis=mito.uniforms.axis={value:slice.axis}
  piece.add(s.put(slice.network,network,true),s.put(slice.mitochondria,mito,true))
  const matrix=s.group(2240,s.membrane(0xad837a,.21,.74,32),new SphereGeometry(1,8,6))
  for(let i=0;i<2240;i++){
    const r=.09+3.43*scatter(i),a=seed(i+1)*Math.PI*2
    const factor=.006+.0072*scatter(i+42)
    matrix.add(r*Math.cos(a),r*Math.sin(a),-.04-.81*scatter(i+7),factor,factor,factor)
  }
  piece.add(matrix.mesh)
  return piece
}
