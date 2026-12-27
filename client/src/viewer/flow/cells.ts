import { InstancedBufferAttribute,InstancedMesh,ShaderMaterial,Vector3 } from 'three'
import { noise } from '../texture.ts'
import { erythrocyte } from './erythrocyte.ts'

export function profile(radius:number,out=new Vector3()) {
  const width=Math.min(3.8,.89*radius)
  // Extra thickness near the centre preserves volume as the disc narrows.
  const growth=2.3*((3.8/width)**2-1)
  const limit=2*Math.sqrt(Math.max(0,(width-2.76)*(2.3-growth)))
  const bend=Math.min(1.1,1.54*(3.8-width),.98*limit)
  return out.set(width,growth,Math.max(0,bend))
}

export function redCells(capacity:number,linear=false) {
  const geometry=erythrocyte(26)
  const form=new InstancedBufferAttribute(new Float32Array(capacity*4),4)
  const light=new InstancedBufferAttribute(new Float32Array(capacity),1)
  geometry.setAttribute('shape',form)
  geometry.setAttribute('lightDepth',light)
  const material=new ShaderMaterial({
    transparent:true,depthWrite:true,defines:linear?{ARTERY:1}:{},
    vertexShader:`
      attribute vec4 shape;
      attribute float lightDepth;
      varying vec2 stain;
      varying float surfaceDepth;
      varying vec3 n,p;
      void main(){
        float t=uv.y*3.14159265;
        float s=sin(t),c=cos(t);
        float a=uv.x*6.28318531;
        vec3 radial=vec3(sin(a),0.,cos(a));
        float h=.46+2.3*s*s+shape.y*c*c;
        p=radial*shape.x*s;
        p.y=-c*h+shape.z*c*c;
        float dy=s*(h-2.*(2.3-shape.y)*c*c-2.*shape.z*c);
        vec3 norm=radial*dy-vec3(0.,shape.x*c,0.);
        n=normalMatrix*mat3(instanceMatrix)*normalize(norm);
        stain=vec2(shape.w,lightDepth);
        surfaceDepth=instanceMatrix[3].z;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader:noise+`
      varying vec2 stain;
      varying float surfaceDepth;
      varying vec3 n,p;
      void main(){
        float grain=fleck(p*3.5);
        vec3 q=gradient(normalize(n),.09*grain);
        float light=dot(q,normalize(vec3(-.5,.67,.84)));
        float rim=pow(1.-abs(q.z),1.56);
        float shine=highlight(q);
        vec3 hue=mix(vec3(.93,.088,.052),vec3(.47,.024,.114),stain.x);
        vec3 ink=hue*(.53+.35*light+.136*grain)+vec3(.22,.035,.022)*rim;
        ink+=shine*vec3(.86,.58,.54);
        ink+=vec3(.096,.013,.006)*smoothstep(.42,1.9,abs(p.y));
        #ifdef ARTERY
          float front=smoothstep(-24.,24.,surfaceDepth);
          ink*=vec3(.63,.106,.185)*(.31+.69*front);
          ink+=shine*vec3(.42,.21,.16)*front;
          ink=mix(vec3(.054,.004,.012),ink,.65+.35*front);
        #endif
        gl_FragColor=vec4(ink,stain.y);
      }`,
  })
  const mesh=new InstancedMesh(geometry,material,capacity)
  const param=new Vector3()
  mesh.frustumCulled=false
  function set(i:number,radius:number,extraction:number,visibility:number) {
    profile(radius,param)
    form.setXYZW(i,param.x,param.y,param.z,extraction)
    light.setX(i,visibility)
  }
  function upload(){
    mesh.instanceMatrix.needsUpdate=true
    form.needsUpdate=true
    light.needsUpdate=true
  }
  return {mesh,set,upload}
}
