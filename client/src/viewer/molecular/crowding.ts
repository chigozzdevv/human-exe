import { PlaneGeometry,Vector3 } from 'three'
import { redHeight,redRadius } from '../flow/erythrocyte.ts'
import { scatter } from '../flow/particles.ts'
import type { Slide } from '../micro/slide.ts'

export const cellSites=23500
export const plasmaSites=6200

export function proteinPosition(index:number,inside:boolean,out:Vector3){
  const angle=index*2.39996323
  if(!inside){
    const radius=.097+.867*Math.cbrt(scatter(index+486))
    return out.setFromSphericalCoords(radius,Math.acos(2*scatter(index+851)-1),angle)
  }
  const r=.957*scatter(index+779)**.71
  const height=.93*redHeight(r)*(2*scatter(index+63)-1)
  return out.set(r*redRadius*Math.cos(angle),height,r*redRadius*Math.sin(angle))
}

// A representative protein suspension bridges the gap between cells and resolved backbones.
export function crowding(s:Slide,inside:boolean){
  const size=inside?.0033:.0045
  const count=inside?cellSites:plasmaSites
  const material=s.membrane(inside?0xc3453e:0xbe765a,0,.68,1,{
    common:'uniform float clock,aperture; varying vec2 disc; varying float scatterLight;',
    attributes:'uniform float near,range;',
    vertex:`
      vec3 c=instanceMatrix[3].xyz;
      float t=dot(c,vec3(33.,72.,49.))+clock;
      c+=vec3(sin(t),cos(t*1.37),cos(t*1.56))*.0014;
      mat3 view=mat3(modelViewMatrix);
      float scale=length(view[0]);
      vec3 eye=(modelViewMatrix*vec4(c,1.)).xyz;
      float layer=(near+.28*range+eye.z)/range;
      float depth=abs(layer);
      float occlude=smoothstep(-.02,.39,layer)*(1.-smoothstep(.29,.93,length(eye.xy)/range));
      float fade=(1.-occlude)*(1.-smoothstep(.36,1.29,depth));
      ${inside?'':'fade*=1.-smoothstep(.48,.965,length(c));'}
      float spread=1.+.94*smoothstep(.045,.5,depth);
      float radius=max(${size},range*.00093/scale);
      scatterLight=fade*aperture*(.83+.16*sin(t))/(spread*spread);
      disc=position.xy;
      vec3 offset=transpose(view)*position/scale;
      p.xyz=c+offset*radius*spread;
    `,
    fragment:`
      float rr=dot(disc,disc);
      if(rr>1.||scatterLight<.01)discard;
    `,
    normal:'normalize(vec3(disc,sqrt(max(0.,1.-rr))))',
    color:'color=color*.71+vec3(.076,.011,.009);',
    opacity:'opacity*scatterLight*(1.-smoothstep(.2,1.,rr))',
  })
  const grain=s.group(count,material,new PlaneGeometry(2,2))
  const p=new Vector3()
  for(let i=0;i<count;i++){
    proteinPosition(i,inside,p)
    grain.add(p.x,p.y,p.z,1,1,1)
  }
  const {mesh}=grain
  material.uniforms.clock={value:0}
  material.uniforms.aperture={value:0}
  function update(time:number,illumination:number){
    mesh.visible=illumination>0
    material.uniforms.aperture.value=illumination
    material.uniforms.clock.value=time*.47
  }
  return {mesh,update}
}
