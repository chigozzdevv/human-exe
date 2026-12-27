import { DoubleSide, ShaderMaterial, type Vector3 } from 'three'
import { poseUniforms,stepShader } from '../muscle/joints.ts'
import { followChest,heartMotion } from '../heart/motion.ts'
import { noise } from '../texture.ts'
import { vitals } from '../../simulation/vitals.ts'
export { baseline } from '../../simulation/vitals.ts'

export function motion(seconds: number) {
  const {heart,lung}=vitals(seconds)
  return { beat:heart.beat, breath:lung.breath }
}

const vertexShader = `
  varying vec3 vN;
  #ifdef DUCT
    varying float branch;
  #endif
  #ifdef VESSEL_WALL
    varying float oxygenated;
  #endif
  #ifdef FINE_TISSUE
    varying vec3 tissuePosition;
  #endif
  #ifdef EPICARDIAL
    attribute vec3 _fibre;
    attribute float _region;
  #endif
  #ifdef VESSEL_WALL
    attribute float supply;
  #endif
  #ifdef DUCT
    attribute float duct;
  #endif
  uniform vec3 center, heart;
  ${followChest}
  ${heartMotion}
  ${stepShader}
  uniform float beat, breath, id;
  void main() {
    vN = normalMatrix * normal;
    #ifdef DUCT
      branch=duct;
    #endif
    #ifdef VESSEL_WALL
      oxygenated=supply;
    #endif
    vec3 p = (modelMatrix * vec4(position, 1.)).xyz;
    #ifdef FINE_TISSUE
      tissuePosition=(p-center)*1000.;
    #endif
    if (id == 21.) {
      #ifdef EPICARDIAL
        vec3 offset=p-center;
        float contraction=beat*(1.-smoothstep(1.9,2.5,_region));
        vec3 along=normalMatrix*_fibre;
        float strand=sin(dot(position*1000.,_fibre.yzx)*2.3);
        vN=normalize(vN+strand*.044*along);
        float theta=contraction*offset.y*1.21;
        p.xz=center.xz+mat2(cos(theta),-sin(theta),sin(theta),cos(theta))*offset.xz*(1.-.057*contraction);
        p.y-=.039*contraction*offset.y;
      #else
        p=contractHeart(p,center,beat);
      #endif
    }
    if(id>=15.) p=thorax(p,heart,breath);
    stepLeg(p,vN);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  }
`
const fragmentShader = `
  varying vec3 vN;
  #ifdef DUCT
    varying float branch;
  #endif
  #ifdef VESSEL_WALL
    varying float oxygenated;
  #endif
  #ifdef FINE_TISSUE
    varying vec3 tissuePosition;
  #endif
  uniform float id, plane;
  #ifdef FINE_TISSUE
    ${noise}
    float surfaceDetail(vec3 p,inout vec3 n) {
      float stepSize=max(length(dFdx(p)),length(dFdy(p)));
      float cells=1.-smoothstep(.12,.68,stepSize);
      float rough=1.-smoothstep(.32,1.42,stepSize);
      vec3 f=p*.18;
      float lobe=fleck(f*.44);
      float bed=fleck(f+1.3*lobe);
      float hue=fleck(f*1.7-1.4*bed);
      vec3 grain=p*.94+vec3(1.9*lobe,1.8*hue,1.3*bed);
      float fiber=fleck(grain*vec3(.38,1.8,.56)+2.7*bed);
      float pore=fleck(grain*3.9);
      float strands=1.-smoothstep(.036,.165,abs(fiber-.46));
      float graininess=(pore-.5)*cells+(fiber-.5)*rough;
      float dry=id==16.?.66:1.;
      float bundles=id==17.||id==29.||id==30.?1.:.4;
      float h=(.21*graininess+bundles*strands*.062*cells+.33*bed+.18*hue);
      if(id==33.||id==36.){
        float acini=smoothstep(.27,.64,fleck(p*.46+1.2*fiber));
        h+=.37*rough*acini;
        hue=mix(hue,acini,.48);
      }
      n=gradient(n,h*dry*rough);
      float m=.24*(lobe-.5)+.18*(bed-.5)+.15*(hue-.5)+.13*graininess;
      return clamp(.808+dry*(m-.048*bundles*cells*strands),.605,.988);
    }
  #endif
  void main() {
    if (gl_FragCoord.z < plane) discard;
    vec3 n = normalize(vN);
    if (n.z < 0.) n = -n;
    float tone=1.;
    #ifdef FINE_TISSUE
      tone=surfaceDetail(tissuePosition,n);
    #endif
    float kind=id;
    #ifdef DUCT
      if(branch>.5)kind=id==33.?37.:38.;
    #endif
    #ifdef VESSEL_WALL
      kind=19.+step(.5,oxygenated);
    #endif
    gl_FragColor = vec4(n.xy * .5 + .5, kind / 64., gl_FrontFacing ? tone : .25);
  }
`
export function tissue(id: number, center: Vector3,epicardial=false,lower=false,vessel=false,duct=false) {
  return new ShaderMaterial({
    side: DoubleSide, vertexShader, fragmentShader,
    defines:{
      ...(epicardial ? {EPICARDIAL:1} : lower ? {LOWER_BODY:1} : {}),
      ...(vessel?{VESSEL_WALL:1}:{}),
      ...(duct?{DUCT:1}:{}),
      ...((id>=16||id>0&&id<=12)?{FINE_TISSUE:1}:{}),
    },
    uniforms: {
      ...lower?poseUniforms():{},
      id: { value: id }, center: { value: center }, heart: { value: center },
      beat: { value: 0 }, breath: { value: 0 }, plane: { value: 0 },
    },
  })
}
