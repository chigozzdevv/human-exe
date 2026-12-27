import { Vector3 } from 'three'
import type { VascularModel } from '../flow/routes.ts'

export function cardiacOrigin(network:{body:VascularModel['body'],branches:{stations:{p:Vector3}[]}[]}) {
  const offset=network.body==='female' ? new Vector3(.039,-.001,-.003) : new Vector3(.041,.001,.002)
  return offset.add(network.branches[0].stations[0].p)
}
const excursion=new Vector3(0,-.0042,.0016)
const inner=.060,outer=.115
export const respiratoryRange={above:.206,below:.331}

export function chestMargin(breath:number) {
  return .0002+.0163*Math.abs(breath)
}

export function displacement(breath:number,out:Vector3) {
  return out.copy(excursion).multiplyScalar(breath)
}

export function attachment(p:Vector3,center:Vector3) {
  const t=Math.min(1,Math.max(0,(p.distanceTo(center)-inner)/(outer-inner)))
  return 1-t*t*(3-2*t)
}

const fade=(a:number,b:number,x:number)=>{
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}

export function chestPoint(p:Vector3,origin:Vector3,amplitude:number,out:Vector3) {
  const sy=p.y-origin.y
  const core=attachment(p,origin)
  const limit=sy<0?respiratoryRange.below:respiratoryRange.above
  const motion=(1-fade(.124,limit,Math.abs(sy)))*(1-fade(.16,.218,Math.abs(p.x)))*(1-core)
  const lateral=Math.max(-1,Math.min(1,p.x/.111))
  const lift=fade(-.072,.052,p.z)
  return out.set(
    p.x+amplitude*motion*.0035*lateral,
    p.y+amplitude*(core*excursion.y+motion*(.002*lift-.015*(1-fade(-.1,.095,sy)))),
    p.z+amplitude*(core*excursion.z+motion*(.0063*lift-.0015)),
  )
}

export const followChest=`
  vec3 chestOffset(vec2 ground,vec3 relative,float amplitude) {
    float core=1.-smoothstep(${inner},${outer},length(relative));
    float y=relative.y;
    float limit=y<0.?${respiratoryRange.below}:${respiratoryRange.above};
    float move=(1.-smoothstep(.124,limit,abs(y)))*(1.-smoothstep(.16,.218,abs(ground.x)))*(1.-core);
    float rise=smoothstep(-.072,.052,ground.y);
    vec3 along=vec3(.0035*clamp(ground.x/.111,-1.,1.),.002*rise-.015*(1.-smoothstep(-.1,.095,y)),.0063*rise-.0015);
    return (vec3(0.,${excursion.y},${excursion.z})*core+along*move)*amplitude;
  }
  vec3 thorax(vec3 p,vec3 origin,float amplitude) {
    return p+chestOffset(p.xz,p-origin,amplitude);
  }`

export const projectTissue=`
  ${followChest}
  uniform vec3 cardiacCenter;
  uniform float inspiration;
  vec4 projectTissue(vec3 p) {
    vec3 world=(modelMatrix*vec4(p,1.)).xyz;
    return projectionMatrix*viewMatrix*vec4(thorax(world,cardiacCenter,inspiration),1.);
  }`

export function respiratoryPose(){
  const origin=new Vector3()
  const uniforms={cardiacCenter:{value:origin},inspiration:{value:0}}
  let prior:VascularModel|undefined
  function update(network:VascularModel|undefined,amplitude:number) {
    if(network && prior!==network)origin.copy(cardiacOrigin(network))
    prior=network
    uniforms.inspiration.value=network?amplitude:0
  }
  function point(p:Vector3,out=new Vector3()){
    return chestPoint(p,origin,uniforms.inspiration.value,out)
  }
  return {uniforms,update,point}
}
export type RespiratoryPose=ReturnType<typeof respiratoryPose>

export const heartMotion=`
  vec3 contractHeart(vec3 p,vec3 center,float beat) {
    vec3 d=p-center;
    float theta=beat*d.y*.94;
    p.xz=center.xz+mat2(cos(theta),-sin(theta),sin(theta),cos(theta))*d.xz*(1.-.093*beat);
    p.y-=.058*beat*d.y;
    return p;
  }`

export function cardiacPoint(p:Vector3,center:Vector3,beat:number,out:Vector3) {
  const x=p.x-center.x,y=p.y-center.y,z=p.z-center.z
  const theta=beat*y*.94,c=Math.cos(theta),s=Math.sin(theta),scale=1-.093*beat
  return out.set(center.x+(x*c+z*s)*scale,p.y-.058*beat*y,center.z+(z*c-x*s)*scale)
}
