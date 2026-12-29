import { Euler,SphereGeometry } from 'three'
import { compound } from '../../simulation/molecular/library.ts'
import { scatter } from '../flow/particles.ts'
import { point,type Slide } from '../micro/slide.ts'
import { coordinates } from './atoms.ts'

const count=1340
const centers=Array.from({length:count},(_,i)=>{
  const r=43+39*scatter(i+3018)
  return point().setFromSphericalCoords(r,Math.acos(2*scatter(i+177)-1),i*2.399963)
})

// Muted water outside the counted field stays distinct from the resolved solute.
export function solvent(s:Slide){
  const molecule=coordinates(compound('water'))
  const material=s.membrane(0xafd7e3,.02,.53,.82,{
    common:'uniform float motion;varying float veil;',
    vertex:`
      vec3 site=instanceMatrix[3].xyz;
      float t=motion+.045*site.y+.137*site.z;
      p.xyz+=vec3(.21*sin(t),.29*cos(1.12*t),.21*sin(1.74*t));
      vec3 delta=mat3(modelViewMatrix)*site;
      float edge=length(delta.xy);
      float exposed=1.-smoothstep(-21.,15.,delta.z);
      veil=max(.59*exposed,smoothstep(24.,46.,edge));
      veil*=1.-smoothstep(59.,83.,length(site));
    `,
    color:`
      color*=.66+.25*rim;
      color+=vec3(.043,.22,.32)*gleam;
    `,
    opacity:'opacity*veil*(.38+.5*rim+.12*light)',
  })
  material.uniforms.motion={value:0}
  const field=s.group(count*molecule.length,material,new SphereGeometry(1,10,8))
  const rotation=new Euler(),atom=point()
  for(const [i,center] of centers.entries()){
    rotation.set(2.7*i,.81*i,i*5.91)
    for(const [j,position] of molecule.entries()){
      atom.copy(position).applyEuler(rotation).multiplyScalar(1.16).add(center)
      const r=j?.38:.84
      field.add(atom.x,atom.y,atom.z,r,r,r,0,0,0,j?0xefffff:0x99ccdb)
    }
  }
  return (time:number,enabled:boolean)=>{
    field.mesh.visible=enabled
    material.uniforms.motion.value=time*.82
  }
}
