import { DoubleSide,Matrix4,Mesh,ShaderMaterial,Vector3 } from 'three'
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js'
import { noise,endothelium } from '../texture.ts'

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
    fragmentShader:noise+endothelium+`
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
        float pixel=max(fwidth(y),fwidth(d));
        float edge=d+26.*(2.*pores-1.)+15.*sin(.022*y);
        float fat=smoothstep(1820.,2140.,edge+330.*coarse+238.*grain);
        float margin=1.-smoothstep(12.,56.,pixel);
        vec2 coord=vec2(d,y)+vec2(grain,coarse)*670.;
        vec2 lobule=wallCell(coord/vec2(1210.,1640.));
        float boundary=1.-smoothstep(.0,.092+pixel*.00027,lobule.y-lobule.x);
        vec2 cells=wallCell((coord+pores*23.)/94.);
        float wall=margin*(1.-smoothstep(.0,.166+pixel*.003,cells.y-cells.x));
        float line=fleck(vec3(.057*d+.43*pores+.7*grain,.005*y,.54));
        float striae=margin*(.36*pores+.64*line-.4);
        float relief=mix(.32*striae,.33*boundary+.23*wall+.29*margin*cells.x,fat);
        vec3 n=gradient(vec3(0.,0.,1.),relief*3.);
        vec3 dermis=mix(vec3(.39,.093,.077),vec3(.82,.366,.25),.52*pores+.33*grain+striae);
        float papilla=1.-smoothstep(84.,149.,edge+22.*sin(.051*y)+26.*line);
        dermis=mix(dermis,vec3(.32,.067,.092),papilla*.82);
        dermis=mix(vec3(.96,.654,.473),dermis,smoothstep(9.,31.,edge));
        vec3 fatCells=mix(vec3(.416,.133,.074),vec3(.958,.565,.236),.59*grain+.31*coarse+.26*pores);
        fatCells=mix(fatCells,vec3(.56,.205,.134),.71*boundary+.39*wall);
        fatCells+=margin*vec3(.111,.067,.038)*exp(-9.*cells.x*cells.x);
        vec3 hue=mix(dermis,fatCells,fat);
        hue*=(.64+.36*dot(n,normalize(vec3(-.5,.53,.74))))*(.61+.53*coarse+.29*grain);
        hue+=.21*highlight(n);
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
