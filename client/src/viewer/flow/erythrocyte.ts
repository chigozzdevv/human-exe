import { membrane } from '../micro/membrane.ts'
import { type Color, LatheGeometry, Vector2 } from 'three'

export const redRadius=3.8

export function redHeight(fraction:number){
  const r2=fraction*fraction
  return Math.sqrt(Math.max(0,1-r2))*(.46+2.3*r2)
}

export function erythrocyte(detail=28) {
  const profile = Array.from({length: detail+1}, (_,i) => {
    const a = i*Math.PI/detail, r = Math.sin(a)
    return new Vector2(redRadius*r,(a<Math.PI/2?-1:1)*redHeight(r))
  })
  return new LatheGeometry(profile,detail-4)
}

export function cellPaint(base:Color,front:{value:number},range:{value:number}){
  // Feather the near plane over a few cell radii as the lens passes through the blood column.
  return membrane(base,front,range,0xc51a33,.117,1,.86,{
    local:true,
    fragment:`
      float distanceInRadii=dz/${redRadius};
      if(distanceInRadii<3.25){
        float coverage=smoothstep(1.,3.25,distanceInRadii);
        float threshold=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        if(threshold>=coverage)discard;
      }
    `,
    color:`
      float face=abs(dot(n,normalize(vec3(.3,.26,.75))));
      color*=vec3(1.03,.77,.74)*(.74+.33*face);
      color+=vec3(.158,.009,.012)*rim+vec3(.267,.112,.068)*gleam;
      color+=vec3(.028,.002,.006)*fleck(24.*P);
    `,
  })
}
