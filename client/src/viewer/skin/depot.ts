import { Group, SphereGeometry } from 'three'
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js'
import type { Surface } from '../../simulation/surface.ts'
import { fraction,particles,scatter,seed } from '../flow/particles.ts'
import { point,type Slide } from '../micro/slide.ts'
import type { dermalLoop } from './plexus.ts'
import { ridge } from './layers.ts'

type Plexus=ReturnType<typeof dermalLoop>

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
  const center=point(-2650,0,200)
  const envelope=s.membrane(0xebb33c,.081,.23,.012,{
    vertex:'p.xyz*=1.+.12*sin(5.*p.z+2.*p.y)*cos(3.*p.x+p.y)+.067*cos(p.z*13.23+2.*p.x);',
  })
  const pool=s.put(new SphereGeometry(1,58,45),envelope)
  pool.position.copy(center)
  liquid.add(pool)
  const dots=particles(1040,false)
  s.scene.add(dots.points)
  const p=point(),q=point(),dot=point()
  function draw(value:Surface,clock:number,height:number,ratio:number){
    const active=patch.visible=value.kind==='patch'
    const injected=liquid.visible=value.kind==='injection'
    dots.begin(height,ratio,active?2.5:1.7,11.4)
    if(!active&&!injected)return dots.end()
    const remaining=value.released==null?1:Math.max(0,1-value.released)
    const size=Math.cbrt(remaining)
    pool.scale.set(132*size,272*size,122*size)
    pool.visible=remaining>.001
    if(injected)for(let i=0;i<316;i++){
      p.setFromSphericalCoords(Math.cbrt(seed(i+216)),Math.acos(1-2*scatter(i)),i*2.38+clock*.26)
      p.multiply(pool.scale).add(center)
      dots.add(p,16.3,.84*size)
    }
    const supply=active?plexus.bed:plexus.branches
    for(let i=0;i<561;i++){
      const t=fraction(seed(i+1)+clock*(.232+.073*scatter(i+522)))
      const k=Math.floor((active?.17+.66*scatter(i):scatter(i))*supply.length)
      const path=active?plexus.bed[k].path:plexus.branches[k]
      if(active){
        const location=plexus.bed[k].middle
        const y=location.y+153*(scatter(i+13)-.5)
        p.set(ridge(y,location.z)+49,y,location.z+167*scatter(i+93))
      } else {
        p.setFromSphericalCoords(.88,Math.acos(1-2*scatter(i)),i*2.39)
        p.multiply(pool.scale).add(center)
      }
      const target=active?.5:.3+.36*scatter(i+231)
      const handoff=.51
      if(t<handoff){
        path.getPoint(target,q)
        const u=t/handoff
        dot.lerpVectors(p,q,u)
        const wave=Math.sin(Math.PI*u)
        dot.y+=wave*(48*Math.sin(i+u*8))
        dot.z+=wave*(36*Math.cos(3*i+u*7))
      } else if(!active||t<.81)path.getPoint(target+(1-target)*(t-handoff)/(active?.3:1-handoff),dot)
      else plexus.drain.getPointAt((t-.81)/.19,dot)
      const transfer=active?1:Math.sqrt(value.rate??size)
      const alpha=Math.min(1,t*12,(1-t)*12)*transfer
      dots.add(dot,active?13.4:14.4,.94*alpha)
    }
    dots.end()
  }
  return {draw,dispose:dots.dispose}
}
