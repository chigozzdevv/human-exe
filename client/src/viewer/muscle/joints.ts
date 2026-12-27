import { Float32BufferAttribute, Matrix4, Vector3, Vector4, type BufferGeometry, type ShaderMaterial } from 'three'
import type { Body } from '#player'
import type { Stride } from '../../simulation/movement.ts'
import anchors from '../../../../data/parameters/muscle.json' with {type:'json'}
import { ease } from '../atlas/journey.ts'

type Side='l'|'r'
export type Posture=ReturnType<typeof posture>
const rest=()=>new Vector4(1,0,0,0)

function pivot(parent:Vector4,[y,z]:number[],angle:number,dy=0,dz=0) {
  const c=Math.cos(angle),s=Math.sin(angle)
  const a=parent.x*c-parent.y*s,b=parent.x*s+parent.y*c
  return new Vector4(a,b,parent.z+parent.x*(y+dy)-parent.y*(z+dz)-a*y+b*z,
    parent.w+parent.y*(y+dy)+parent.x*(z+dz)-b*y-a*z)
}

function limb(body:Body,side:Side,joint:Stride[Side]) {
  const [hip,knee,ankle,patella]=anchors[body].hinges[side]
  const k=joint.knee
  const support=body==='male'?ease(k,.28,.64)*.00096:0
  const upper=pivot(rest(),hip,joint.hip)
  const shin=pivot(upper,knee,k,-support*Math.cos(k),-support*Math.sin(k))
  const foot=pivot(shin,ankle,-joint.hip-k)
  const cap=pivot(upper,patella,.61*k,-.029*k,-.006*k*k)
  return [upper,shin,foot,cap]
}

export function posture(body:Body,stride?:Stride) {
  if(!stride||stride.effort===0)return
  const transforms=[...limb(body,'l',stride.l),...limb(body,'r',stride.r)]
  const thigh=(side:Side)=>{
    const {x:c,y:s,z:y,w:z}=transforms[side==='l'?0:4]
    return new Matrix4().set(1,0,0,0, 0,c,-s,y, 0,s,c,z, 0,0,0,1)
  }
  return {body,transforms,thigh}
}

const soft=new Set(['skin','supply','muscle','nerve','vessels'])
export function attachment(body:Body,key:string,p:Vector3,q=new Vector4()) {
  const [[hip],[knee,z],[ankle],[cap]]=anchors[body].hinges[p.x>0?'l':'r']
  const y=p.y
  if(key.startsWith('femur_')||key==='articular_cartilage_of_knee')return q.set(1,0,0,0)
  if(key.startsWith('lower_leg_')||key==='meniscus')return q.set(0,1,0,0)
  if(key.startsWith('foot_'))return q.set(0,0,1,0)
  if(key.startsWith('patella_'))return q.set(0,0,0,1)
  if(key.includes('cruciate')||key.includes('collateral')){
    const level=knee-.018
    const top=key.includes('cruciate')?ease(y,level-.003,level+.012):ease(y,level-.016,level+.018)
    return q.set(top,1-top,0,0)
  }
  if(key==='ligament') {
    const upper=ease(y,cap-.042,cap-.021)
    return q.set(0,1-upper,0,upper)
  }
  if(key==='tendon') {
    const upper=ease(y,cap+.019,cap+.077)
    return q.set(upper,0,0,1-upper)
  }
  const width=Math.abs(p.x)
  const posterior=(key==='skin'?.25:1)*(1-ease(p.z-z,-.008,.015))
  const lower=1-ease(y,knee-.068+.054*posterior,knee+.043-.031*posterior)
  const advance=ease(p.z,-.017,.004),toe=ease(p.z,.002,.022)
  const distal=1-ease(y,ankle-.035+.033*advance+.014*toe,ankle+.018+.001*advance+.02*toe)
  const front=ease(p.z-z,.008,.033)
  const kneecap=front*ease(y,cap-.073,cap-.026)*(1-ease(y,cap+.016,cap+.085))
  const gate=(1-ease(y,hip-.074,hip+.053))*(1-ease(width,.184,.194))*ease(width,0,.036)
  if(key==='muscle'){
    const raised=1-ease(y,hip-.061,hip+.054)
    return q.set(raised*(1-kneecap),0,0,raised*kneecap)
  }
  const blend=(1-kneecap)*gate
  return q.set((1-lower)*blend,(lower-distal)*blend,distal*blend,kneecap*gate)
}

function clearance(body:Body,key:string,p:Vector3) {
  if(key!=='skin'&&key!=='nerve'&&key!=='supply'&&key!=='vessels'&&!key.includes('ies_leg')&&!key.includes('veins_leg'))return 0
  const [knee,z]=anchors[body].hinges[p.x>0?'l':'r'][1]
  return -.0047*(1-ease(p.z-z,-.012,.008))*(1-ease(Math.abs(p.y-knee),.016,.061))
}

export function posePoint(p:Vector3,pose:Posture,key='supply',out=new Vector3()) {
  if(!pose)return out.copy(p)
  return articulate(p,pose,attachment(pose.body,key,p),clearance(pose.body,key,p),out)
}

export function articulate(p:Vector3,pose:NonNullable<Posture>,w:Vector4,shift:number,out:Vector3) {
  const index=p.x>0?0:4
  const {y,z}=p
  out.copy(p)
  out.z+=shift*(pose.transforms[index+1].y-pose.transforms[index].y)
  for(let i=0;i<4;i++){
    const t=pose.transforms[index+i],weight=w.getComponent(i)
    out.y+=weight*((t.x-1)*y-t.y*z+t.z)
    out.z+=weight*(t.y*y+(t.x-1)*z+t.w)
  }
  return out
}

export function attach(body:Body,g:BufferGeometry,key:string,world?:Matrix4) {
  if(!soft.has(key)&&!/(?:leg|veins_pelvis|arteries_pelvis|femur|patella|foot|ligament|cartilage|meniscus|tendon|calf|quad|adductor|shin|gluteal|hamstring)/.test(key))return false
  const attr=g.attributes.position
  const shift=new Float32BufferAttribute(new Float32Array(attr.count),1)
  const weights=new Float32BufferAttribute(new Float32Array(4*attr.count),4)
  const p=new Vector3(),q=new Vector4()
  for(let i=0;i<attr.count;i++){
    p.fromBufferAttribute(attr,i)
    if(world)p.applyMatrix4(world)
    attachment(body,key,p,q)
    shift.setX(i,clearance(body,key,p))
    weights.setXYZW(i,q.x,q.y,q.z,q.w)
  }
  g.setAttribute('joints',weights)
  g.setAttribute('relief',shift)
  return true
}

export function poseUniforms(){
  return {movingLegs:{value:false},legs:{value:Array.from({length:8},rest)}}
}

export function applyPose(mat:ShaderMaterial,pose:Posture) {
  if(!mat.uniforms.movingLegs)return
  mat.uniforms.movingLegs.value=!!pose
  if(pose)mat.uniforms.legs.value=pose.transforms
}

export const stepShader=`
  #ifdef LOWER_BODY
  attribute vec4 joints;
  attribute float relief;
  uniform bool movingLegs;
  uniform vec4 legs[8];
  void stepLeg(inout vec3 p,inout vec3 n) {
    if(!movingLegs)return;
    int i=p.x>0.?0:4;
    vec4 m=joints.x*legs[i]+joints.y*legs[i+1]+joints.z*legs[i+2]+joints.w*legs[i+3];
    m.x+=1.-dot(joints,vec4(1.));
    mat2 rotation=mat2(m.x,m.y,-m.y,m.x);
    p.yz=rotation*p.yz+m.zw;
    p.z+=relief*(legs[i+1].y-legs[i].y);
    vec3 normal=n*mat3(viewMatrix);
    normal.yz=rotation*normal.yz;
    n=mat3(viewMatrix)*normal;
  }
  #else
  void stepLeg(inout vec3 p,inout vec3 n){}
  #endif`
