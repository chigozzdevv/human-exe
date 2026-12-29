import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js'
import { endothelium as lining } from '../texture.ts'
import type { Slide } from './slide.ts'
import { wallRadius } from './suspension.ts'

export function vesselSurface(x:number,angle:number){
  return wallRadius+.69*Math.sin(21*angle+.23*x)+.35*Math.sin(46*angle+.215*x)+.17*Math.cos(7*angle-.04*x)
}

const detail=`
  vec2 surface=vec2(P.x/15.,atan(P.y,-P.z)*4.4);
  surface+=vec2(.06*b+.042*sin(1.4*surface.y),.064*a+.103*sin(surface.x*2.3));
  vec2 cell=wallCell(surface);
  float junction=1.-smoothstep(.006,.056,cell.y-cell.x);
  float nucleus=1.-smoothstep(.111,.178,cell.x);
  float grain=fleck(P*2.);
  color*=vec3(.94,.81,.72)*(.78+.19*grain+.18*light-.29*junction);
  color=mix(color,vec3(.176,.029,.055)*(.72+.47*g+.38*light),nucleus*.89);
  color+=vec3(.077,.041,.033)*max(0.,.92-abs(cell.x-.179)*27.)+.072*gleam;`

export function endothelium(s:Slide){
  const half=Math.PI*.555
  function sector(start:number,end:number){
    return new ParametricGeometry((u,v,p)=>{
      const x=(u-.5)*198,angle=start+(end-start)*v
      const radius=vesselSurface(x,angle)
      p.set(x,radius*Math.sin(angle),-radius*Math.cos(angle))
    },164,92)
  }
  const liningMaterial=s.membrane(0xca7765,.26,1,.78,{library:lining,color:detail})
  s.put(sector(-half,half),liningMaterial)
  const film=s.membrane(0xbe6561,.106,.44,.68,{
    common:'uniform float opening;',
    color:`
      color*=.83+.26*light;
      float edge=smoothstep(.42,.985,abs(P.y)/length(P.yz));
      float thickness=mix(.46,.034,opening)+.42*edge;
    `,
    opacity:'thickness*opacity',
  })
  const front=s.put(sector(half,2*Math.PI-half),film)
  front.renderOrder=5
  film.uniforms.opening={value:0}
  return (opening:number,immersed:number)=>{
    film.uniforms.opening.value=opening
    film.uniforms.opacity.value=.88*(1-immersed)
    front.visible=immersed<1
  }
}
