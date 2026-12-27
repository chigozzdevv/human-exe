import { DoubleSide,Matrix4,Mesh,ShaderMaterial,Vector3 } from 'three'
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js'
import { noise } from '../texture.ts'

const width=32000,steps=100

export function contour(skin:Mesh,frame:Matrix4){
  const local=frame.clone().invert().multiply(skin.matrixWorld)
  const samples=new Float32Array(steps+1).fill(-Infinity)
  const {index,attributes:{position}}=skin.geometry
  const points=Array.from({length:position.count},(_,i)=>new Vector3().fromBufferAttribute(position,i).applyMatrix4(local))
  const at=(i:number)=>points[index?index.getX(i):i]
  const coordinate=(y:number)=>(y/width+1)*steps/2
  const a=new Vector3(),b=new Vector3()
  for(let i=0,n=index?.count??position.count;i<n;i+=3){
    const u=at(i),v=at(i+1),w=at(i+2)
    if(Math.min(u.z,v.z,w.z)>0||Math.max(u.z,v.z,w.z)<0||Math.max(u.x,v.x,w.x)<-14000)continue
    let hits=0
    for(let j=0;j<3;j++){
      const p=at(i+j),q=at(i+(j+1)%3)
      if((p.z<0)===(q.z<0))continue
      const s=hits++?b:a
      s.lerpVectors(p,q,p.z/(p.z-q.z))
    }
    if(hits!==2||a.y===b.y)continue
    const start=coordinate(Math.min(a.y,b.y)),end=coordinate(Math.max(a.y,b.y))
    for(let j=Math.max(0,Math.ceil(start));j<=Math.min(steps,end);j++) {
      const y=(j*2/steps-1)*width
      const depth=a.x+(b.x-a.x)*(y-a.y)/(b.y-a.y)
      if(depth<12000)samples[j]=Math.max(samples[j],depth)
    }
  }
  for(let i=0;i<=steps;i++)if(!Number.isFinite(samples[i]))samples[i]=i?samples[i-1]:0
  return (y:number)=>{
    const k=Math.max(0,Math.min(steps,coordinate(y)))
    const i=Math.min(steps-1,Math.floor(k))
    return samples[i]*(1-k+i)+samples[i+1]*(k-i)
  }
}

export function windowSection(frame:Matrix4,outline:ReturnType<typeof contour>){
  const shape=new ParametricGeometry((u,v,p)=>{
    const y=(u-.5)*width*2
    p.set(outline(y)-v*28100,y,-198)
  },steps,1)
  const material=new ShaderMaterial({
    side:DoubleSide,transparent:true,depthWrite:false,uniforms:{opacity:{value:1}},
    vertexShader:`
      varying vec2 st;
      void main(){
        st=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:noise+`
      varying vec2 st;
      uniform float opacity;
      void main(){
        float y=(st.x-.5)*64000.;
        float d=st.y*28100.;
        float grain=fleck(vec3(d*.0013,y*.0018,6.));
        float coarse=fleck(vec3(d*.00039,y*.00038,.91));
        float pores=fleck(vec3(d*.0057,y*.0065,6.51));
        float bridge=1.-smoothstep(.45,1.,abs(2.*st.x-1.));
        float diffusion=1.-smoothstep(.1,1.,st.y);
        float edge=d+44.*(2.*grain-1.);
        float fat=smoothstep(1860.,2440.,edge+460.*coarse);
        vec3 hue=mix(vec3(.72,.252,.171),vec3(.92,.48,.177),fat);
        hue*=.37+.43*grain+.43*coarse+.28*pores;
        hue=mix(vec3(1.,.68,.51),hue,smoothstep(0.,238.,edge));
        gl_FragColor=vec4(hue,opacity*bridge*diffusion);
        #include <colorspace_fragment>
      }`,
  })
  const tissue=new Mesh(shape,material)
  tissue.renderOrder=-1
  tissue.matrixAutoUpdate=false
  tissue.matrix.copy(frame)
  return {tissue,material,dispose(){material.dispose();shape.dispose()}}
}
