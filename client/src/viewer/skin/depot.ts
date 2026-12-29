import { Group, SphereGeometry,type Vector3 } from 'three'
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js'
import type { Surface } from '../../simulation/surface.ts'
import { attenuation,fraction,suspension,scatter,seed } from '../flow/particles.ts'
import { point,type Slide } from '../micro/slide.ts'
import type { circulation } from './plexus.ts'
import { ridge } from './layers.ts'

type Plexus=ReturnType<typeof circulation>
type Emit=(p:Vector3,diameter:number,radius:number,strength:number,channel:number)=>void

export const depotCenter=point(-2650,0,200)
export const depotRadii=point(132,272,122)
const swell=.12, ripple=.067
export const depotRipple=swell+ripple

export function depot(s:Slide,plexus:Plexus) {
  const patch=new Group(),liquid=new Group()
  s.scene.add(patch,liquid)
  for(const [i,thickness] of [17,59,91].entries()){
    const film=new ParametricGeometry((u,v,p)=>{
      const y=(u-.5)*5250,z=483-2110*v
      p.set(ridge(y,z)+thickness,y,z)
    },284,22)
    const side=new ParametricGeometry((u,v,p)=>{
      const y=(u-.5)*5250
      p.set(ridge(y,483)+thickness-([17,42,32][i])*v,y,483)
    },284,3)
    const material=s.membrane([0xf6ce8d,0xca8f5c,0x84b4c1][i],.12,.86,.063)
    patch.add(s.put(film,material),s.put(side,material))
  }
  const center=depotCenter
  const motion={value:0}
  const envelope=s.membrane(0xdda456,.055,.36,1.7,{
    local:true,
    vertex:`p.xyz*=1.+${swell}*sin(5.*p.z+2.*p.y)*cos(3.*p.x+p.y)+${ripple}*cos(p.z*13.23+2.*p.x);`,
    library:'uniform float motion;',
    color:`float suspendedDose=fleck(1.58*p+vec3(a,motion,-.6*motion));
      color=mix(color,vec3(.94,.54,.135),.16+.53*suspendedDose);
      color+=vec3(.72,.73,.61)*(.9*gleam+.31*rim);`,
    opacity:'opacity+.28*rim+.15*suspendedDose'
  })
  envelope.uniforms.motion=motion
  const pool=s.put(new SphereGeometry(1,58,45),envelope)
  pool.position.copy(center)
  liquid.add(pool)
  const dots=suspension(561)
  s.scene.add(dots.points)
  const p=point(),dot=point()
  const ports=(patch:boolean)=>Array.from({length:561},(_,i)=>plexus.transport.access(patch,i))
  const film=ports(true),interstitial=ports(false)
  function draw(value:Surface,clock:number,emit:Emit,height?:number,ratio=1){
    const active=patch.visible=value.kind==='patch'
    const injected=liquid.visible=value.kind==='injection'
    if(height)dots.begin(height,ratio,0,11.4)
    if(!active&&!injected){
      if(height)dots.end()
      return
    }
    const remaining=value.released==null?1:Math.max(0,1-value.released)
    const size=Math.cbrt(remaining)
    pool.scale.copy(depotRadii).multiplyScalar(size)
    pool.visible=remaining>.001
    motion.value=clock*.37
    const supply=active?film:interstitial
    const transfer=attenuation(value.rate??(active?value.concentration??0:size))
    const handoff=.51
    for(let i=0;i<supply.length&&transfer>0;i++){
      const t=fraction(seed(i+1)+clock*(.232+.073*scatter(i+522)))
      const port=supply[i]
      if(t>=handoff){
        const {radius,channel}=port.at((t-handoff)/(1-handoff),dot)
        emit(dot,Math.min(radius*1.38,17),radius,transfer,channel)
        continue
      }
      if(!height)continue
      if(active){
        const location=port.point
        const y=location.y+153*(scatter(i+13)-.5)
        const z=location.z+167*scatter(i+93)
        p.set(ridge(y,z)+49,y,z)
      } else {
        p.setFromSphericalCoords(.88,Math.acos(1-2*scatter(i)),i*2.39)
        p.multiply(pool.scale).add(center)
      }
      const u=t/handoff
      dot.lerpVectors(p,port.point,u)
      const wave=Math.sin(Math.PI*u)
      dot.y+=wave*(48*Math.sin(i+u*8))
      dot.z+=wave*(36*Math.cos(3*i+u*7))
      dots.add(dot,9-2*u,(.4+.48*u)*Math.min(1,t*12)*transfer)
    }
    if(height)dots.end()
  }
  return {draw,dispose:dots.dispose}
}
