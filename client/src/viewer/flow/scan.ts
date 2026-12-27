import {Data3DTexture,LinearFilter,LinearMipmapLinearFilter,Mesh,MirroredRepeatWrapping,PlaneGeometry,
  ShaderMaterial,Vector3,type Matrix4} from 'three'
import reference from '../../../../data/parameters/cortex.json' with {type:'json'}
import {noise} from '../texture.ts'
import {ease} from '../atlas/journey.ts'

const {size,pitchNm,anchorNm,start}=reference
const [nx,ny,nz]=size
const origin=new Vector3().fromArray(start.map((x,i)=>(x*pitchNm[i]-anchorNm[i])/1000))
const width=new Vector3().fromArray(size.map((x,i)=>x*pitchNm[i]/1000))

export function scan(buffer:ArrayBuffer){
  const raw=new Uint8Array(buffer)
  if(raw.length!==nx*ny*nz)throw Error('Incomplete H01 cortical field')
  const values=new Uint8Array(raw.length*4)
  for(let j=0;j<raw.length;j++){
    const value=raw[j]
    values[4*j]=(value&15)*17
    values[4*j+1]=(value>>4&3)*85
    values[4*j+2]=(value>>6)*85
    values[4*j+3]=255
  }
  const data=new Data3DTexture(values,nx,ny,nz)
  data.wrapS=data.wrapT=data.wrapR=MirroredRepeatWrapping
  data.magFilter=LinearFilter
  data.minFilter=LinearMipmapLinearFilter
  data.generateMipmaps=true
  data.needsUpdate=true
  return data
}

export function coordinates(p:Vector3){
  return p.clone().sub(origin).divide(width)
}

export function field(data:Data3DTexture,registration:Matrix4,macro=false){
  const strength={value:0},span={value:300}
  const focus={value:new Vector3()}
  const material=new ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:!macro,
    uniforms:{data:{value:data},origin:{value:origin},width:{value:width},span,focus,strength},
    vertexShader:`
      varying vec3 point,direction;
      varying vec2 ndc;
      uniform vec3 focus;
      void main(){
        ndc=position.xy;
        vec4 ray=inverse(projectionMatrix)*vec4(ndc,0.,1.);
        vec3 p=ray.xyz/ray.w;
        bool lens=projectionMatrix[3][3]==0.;
        float z=(modelViewMatrix*vec4(focus,1.)).z;
        if(lens)p*=z/p.z;
        else p.z=z;
        mat4 local=inverse(modelViewMatrix);
        point=(local*vec4(p,1.)).xyz;
        direction=mat3(local)*(lens?p:vec3(0.,0.,-1.));
        gl_Position=vec4(ndc,.99999,1.);
      }`,
    fragmentShader:noise+`
      precision highp sampler3D;
      uniform sampler3D data;
      uniform vec3 origin,width;
      uniform float span,strength;
      varying vec3 point,direction;
      varying vec2 ndc;
      void main(){
        vec3 ray=normalize(direction);
        vec3 side=normalize(cross(ray,abs(ray.y)<.91?vec3(.27,1.,.08):vec3(1.,.05,.04)));
        vec3 light=normalize(cross(side,ray)+side*.62);
        float stepSize=max(length(dFdx(point)),length(dFdy(point)));
        float level=clamp(log2(.49*stepSize),0.,4.)+.35*smoothstep(540.,1300.,span);
        float offset=clamp(.19*span,17.,68.);
        vec3 p=point+ray*offset;
        vec3 uv=(p-origin)/width;
        vec3 edge=max(-uv,uv-1.);
        float outside=smoothstep(.0,.21,max(max(edge.x,edge.y),edge.z));
        float distant=smoothstep(550.,3600.,span);
        float g=fleck(p*.013);
        float grain=fleck(p*.1)*(.8-.67*distant);
        float fine=fleck(p*.0034+g*.18);
        vec3 tc=uv+outside*(vec3(.045,-.018,.061)*g+vec3(.057,-.074,.075)*fine);
        vec3 back=ray*(3.4+1.3*distant)/width;
        vec3 sky=light*2.8/width;
        vec3 color=vec3(0.);
        float alpha=0.;
        for(int i=0;i<11;i++){
          vec3 at=tc+back*float(i);
          vec3 sampleAt=textureLod(data,at,level).rgb;
          vec3 border=textureLod(data,at+sky,level).rgb;
          float soma=smoothstep(.11,.71,sampleAt.y);
          float vessel=smoothstep(.14,.76,sampleAt.z)*(1.-outside);
          float shade=clamp(.43+.89*(sampleAt.y-border.y)+.46*(border.x-sampleAt.x),.08,1.);
          float rim=abs(soma-smoothstep(.12,.72,border.y));
          float density=1.-smoothstep(.17,.89,sampleAt.x);
          vec3 cell=mix(vec3(.085,.104,.173),vec3(.271,.109,.116),fine);
          cell=mix(cell,vec3(.29,.103,.058),soma);
          cell=mix(cell,vec3(.285,.051,.034),vessel);
          cell*=.14+.35*density+.84*shade;
          cell+=rim*vec3(.13,.165,.168)*(.4+.6*shade);
          float f=(.028+.114*density+.41*soma+.31*vessel)*(1.-alpha);
          color+=f*cell*exp(-.157*float(i));
          alpha+=f;
        }
        color*=.28+.19*g+.19*grain;
        color=mix(color,vec3(.014,.009,.023),.26+.38*distant+.07*outside);
        color*=1.-.21*min(1.5,dot(ndc,ndc));
        gl_FragColor=vec4(color,strength);
        #include <colorspace_fragment>
      }`,
  })
  const mesh=new Mesh(new PlaneGeometry(2,2),material)
  mesh.frustumCulled=false
  mesh.matrixAutoUpdate=false
  mesh.matrix.copy(registration)
  mesh.matrixWorldNeedsUpdate=true
  mesh.renderOrder=macro?-10:-127
  mesh.visible=false
  const inverse=registration.clone().invert()
  function align(center:Vector3,height:number,opacity:number){
    focus.value.copy(center).applyMatrix4(inverse)
    span.value=height
    strength.value=opacity*ease(height,29,80)*(1-ease(height,1900,7600))
    mesh.visible=strength.value>.002
  }
  return {mesh,align,dispose(){
    mesh.removeFromParent()
    material.dispose()
    mesh.geometry.dispose()
  }}
}
