import { Color, DoubleSide, ShaderMaterial } from 'three'
import { noise } from '../texture.ts'

export type SurfaceDetail={
  local?:boolean
  common?:string
  attributes?:string
  vertex?:string
  library?:string
  fragment?:string
  normal?:string
  opacity?:string
  color?:string
}

export function membrane(background:Color,near:{value:number},range:{value:number},
  tint:number,ripple:number,alpha:number,frequency:number,detail:SurfaceDetail={}) {
  const m=new ShaderMaterial({
    uniforms:{
      tint:{value:new Color(tint)},ripple:{value:ripple},opacity:{value:alpha},frequency:{value:frequency},
      base:{value:background},near,range
    },
    side:DoubleSide,transparent:alpha<1,depthWrite:alpha>=.98,
    vertexShader:`
      ${detail.common??''}
      ${detail.attributes??''}
      varying vec3 N,P,hue;
      varying float dz;
      void main(){
        vec4 p=vec4(position,1.);
        vec3 n=normal;
        hue=vec3(1.);
        #ifdef USE_INSTANCING
          mat3 m=mat3(instanceMatrix);
          n=m*(n/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])));
          p=instanceMatrix*p;
        #endif
        #ifdef USE_INSTANCING_COLOR
          hue=instanceColor;
        #endif
        ${detail.vertex??''}
        P=${detail.local?'position':'p.xyz'};
        N=normalMatrix*n;
        vec4 pos=modelViewMatrix*p;
        dz=-pos.z;
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader:noise+(detail.library??'')+`
      ${detail.common??''}
      varying vec3 N,P,hue;
      varying float dz;
      uniform vec3 tint,base;
      uniform float near,range,ripple,frequency,opacity;
      void main(){
        ${detail.fragment??''}
        vec3 p=P*frequency;
        float a=fleck(p*.45);
        float b=fleck(2.13*p+a);
        float g=fleck(6.38*p+b);
        vec3 n=${detail.normal??'normalize(N)'};
        if(!gl_FrontFacing)n*=-1.;
        n=gradient(n,(1.26*b+.71*g+a)*ripple);
        vec3 sun=normalize(vec3(-.51,.76,.63));
        float light=dot(sun,n)*.48+.52;
        float rim=pow(1.-abs(n.z),3.);
        float gleam=highlight(n);
        float back=max(0.,dot(n,normalize(vec3(.84,.36,-.42))));
        vec3 color=tint*hue*(.29+light*.84)*(.44+.63*a+.26*b+.17*g)+vec3(.045,.003,.005)*(1.-light);
        color+=hue*vec3(.11,.025,.021)*back;
        color+=vec3(.52,.71,.85)*(rim*.27+gleam*(.55+.27*b));
        color+=vec3(1.,.68,.35)*back*rim*.31;
        ${detail.color??''}
        float mist=smoothstep(.03,1.52,(dz-near)/range);
        gl_FragColor=vec4(mix(color,base,mist*.84),${detail.opacity??'opacity'});
        #include <colorspace_fragment>
      }`,
  })
  m.forceSinglePass=true
  return m
}
