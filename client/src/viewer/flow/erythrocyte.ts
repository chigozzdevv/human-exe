import type { Slide } from '../micro/slide.ts'
import { membrane } from '../micro/membrane.ts'
import { type Color, LatheGeometry, Vector2 } from 'three'

export const redRadius=3.8
const center=.46,shoulder=2.3

export function axialScale(width:number){
  return Math.min(1.18,width*redRadius/(center+shoulder))
}

export function redHeight(fraction:number){
  const r2=fraction*fraction
  return Math.sqrt(Math.max(0,1-r2))*(center+shoulder*r2)
}

export function erythrocyte(detail=28) {
  const profile = Array.from({length: detail+1}, (_,i) => {
    const a = i*Math.PI/detail, r = Math.sin(a)
    return new Vector2(redRadius*r,(a<Math.PI/2?-1:1)*redHeight(r))
  })
  const geometry=new LatheGeometry(profile,detail-4)
  const {uv,normal}=geometry.attributes
  // The derivative of the same biconcave profile keeps both poles and the rim smooth.
  for(let i=0;i<normal.count;i++){
    const a=Math.PI*uv.getY(i),theta=Math.PI*2*uv.getX(i)
    const r=Math.sin(a),c=Math.cos(a)
    const slope=r*(center+shoulder*r*r-2*shoulder*c*c)
    const scale=Math.hypot(slope,redRadius*c)
    normal.setXYZ(i,Math.sin(theta)*slope/scale,-redRadius*c/scale,Math.cos(theta)*slope/scale)
  }
  return geometry
}

export const discSurface={
  local:true,
  color:`
    float radial=clamp(dot(P.xz,P.xz)/${redRadius**2},0.,1.);
    float pit=1.-smoothstep(.014,.46,radial);
    float fold=1.-smoothstep(.012,.235,abs(radial-.245));
    float grazing=pow(1.-abs(n.z),1.68);
    float glint=max(0.,dot(n,normalize(vec3(-.43,.34,1.))));
    float scatter=1.-smoothstep(.46,1.23,abs(P.y));
    float lightBand=pow(glint,48.)+.35*pow(glint,127.);
    vec3 bloom=vec3(.142,.016,.008)*scatter*(.22+.78*abs(n.z));
    color=color*vec3(.92,.64,.57)*(.91-.4*pit-.174*fold+.12*light);
    color+=bloom*pit+vec3(.239,.025,.008)*grazing;
    color+=vec3(.38,.19,.103)*lightBand*(.53+.4*b);
    color+=vec3(.056,.012,.005)*smoothstep(.68,.94,radial)*(1.-grazing);
    float depth=smoothstep(.035,.945,(dz-near)/range);
    color*=mix(vec3(1.),vec3(.54,.33,.42),depth);
  `,
}

export function discPaint(s:Slide,tint:number){
  return s.membrane(tint,.07,1,1.11,discSurface)
}

export function cellPaint(base:Color,front:{value:number},range:{value:number}){
  // Feather the near plane over a few cell radii as the lens passes through the blood column.
  return membrane(base,front,range,0xc51a33,.079,1,.86,{
    ...discSurface,
    fragment:`
      float distanceInRadii=dz/${redRadius};
      if(distanceInRadii<3.25){
        float coverage=smoothstep(1.,3.25,distanceInRadii);
        float threshold=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        if(threshold>=coverage)discard;
      }
    `,
  })
}
