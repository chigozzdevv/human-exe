import { CylinderGeometry, DoubleSide, InstancedMesh, Object3D, ShaderMaterial, Vector3 } from 'three'
import { ease } from '../atlas/journey.ts'
import { scatter } from '../flow/particles.ts'
import { noise } from '../texture.ts'
import type { Matrix4 } from 'three'

export function bundles() {
  const g=new CylinderGeometry(1,1,2,13,25,true)
  const material=new ShaderMaterial({
    transparent:true,depthWrite:true,side:DoubleSide,
    uniforms:{alpha:{value:1},squeeze:{value:1}},
    vertexShader:`
      uniform float squeeze;
      varying vec3 v,p,n;
      varying float seed;
      void main(){
        vec4 q=instanceMatrix*vec4(position,1.);
        seed=instanceMatrix[3].z*3.7+q.x*.47;
        float t=q.y*.071+seed;
        vec3 wave=vec3(.24*sin(t)+.83*sin(q.y*.062)+.11*sin(q.y*.27+seed),0.,.21*cos(t*1.3));
        p=q.xyz+wave;
        vec3 stretch=vec3(inversesqrt(squeeze),squeeze,inversesqrt(squeeze));
        n=normalMatrix*normal;
        v=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p*stretch,1.);
      }`,
    fragmentShader:noise+`
      uniform float alpha;
      varying vec3 v,p,n;
      varying float seed;
      void main() {
        float f=fleck(vec3(p.x*4.,p.y*.15,p.z*5.));
        float g=fleck(p*vec3(62.,3.7,57.));
        float filament=sin(atan(v.z,v.x)*63.+1.28*f+1.5*g+seed);
        float grain=fleck(p*vec3(4.33,2.7,7.82));
        float crosshatch=sin(p.y*31.+g*5.+f*7.);
        float fine=1.-smoothstep(.015,.17,fwidth(p.x));
        float h=.31*f+.27*g+.114*filament+.16*grain+.051*crosshatch*fine;
        vec3 norm=gradient(normalize(n),h);
        float light=dot(norm,normalize(vec3(-.5,.54,.73)));
        float rim=pow(1.-abs(norm.z),2.17);
        float side=smoothstep(-13.,0.,p.z);
        vec3 color=mix(vec3(.51,.139,.112),vec3(.87,.47,.36),h);
        color=color*(.59+.29*light)+.09*rim+highlight(norm)*.5;
        float cut=1.-smoothstep(11.,34.,abs(p.x)+.4*abs(p.y));
        float fade=alpha*cut*(1.-smoothstep(.58,.98,abs(v.y)));
        if(fade<.003)discard;
        gl_FragColor=vec4(color*(.42+.58*side),fade);
      }`,
  })
  material.forceSinglePass=true
  const count=195
  const mesh=new InstancedMesh(g,material,count)
  const block=new Object3D()
  for(let i=0;i<count;i++){
    const col=i%39,row=Math.floor(i/39)
    const x=(col-19)*1.68+.74*(row%2)+.24*(scatter(i+6)-.5)
    const z=-1.11-row*1.56-.47*scatter(3*i)
    block.position.set(x,0,z)
    block.scale.set(.73+.15*scatter(i),39+21*scatter(i+47),.69+.17*scatter(i+127))
    block.updateMatrix()
    mesh.setMatrixAt(i,block.matrix)
  }
  mesh.matrixAutoUpdate=false
  mesh.frustumCulled=false
  function adjust(frame:Matrix4,span:number,squeeze:number) {
    mesh.visible=span<.095
    if(!mesh.visible)return
    material.uniforms.alpha.value=1-ease(span,.027,.095)
    material.uniforms.squeeze.value=squeeze
    mesh.matrix.copy(frame).scale(new Vector3(1e3,1e3,1e3))
    mesh.matrixWorldNeedsUpdate=true
  }
  return {mesh,adjust,dispose(){
    g.dispose()
    material.dispose()
    mesh.dispose()
  }}
}
