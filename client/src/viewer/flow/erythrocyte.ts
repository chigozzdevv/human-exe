import { membrane } from '../micro/membrane.ts'
import { type Color, LatheGeometry, Vector2 } from 'three'

export function erythrocyte(detail=28) {
  const profile = Array.from({length: detail+1}, (_,i) => {
    const a = i*Math.PI/detail, r = Math.sin(a)
    return new Vector2(3.8*r, -Math.cos(a)*(.46+2.3*r*r))
  })
  return new LatheGeometry(profile,detail-4)
}

export function cellPaint(base:Color,front:{value:number},range:{value:number}){
  return membrane(base,front,range,0xc51a33,.117,1,.86,{
    local:true,
    color:`
      float face=abs(dot(n,normalize(vec3(.3,.26,.75))));
      color*=vec3(1.03,.77,.74)*(.74+.33*face);
      color+=vec3(.158,.009,.012)*rim+vec3(.267,.112,.068)*gleam;
      color+=vec3(.028,.002,.006)*fleck(24.*P);
    `,
  })
}
