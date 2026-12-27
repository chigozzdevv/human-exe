import { BufferAttribute,Vector3 } from 'three'
import { sleeve } from './sleeve.ts'

const layers=12,sides=96

export function leaflets(wall:ReturnType<typeof sleeve>,row:number,count:number){
  const ventricular=row>1
  const phase=count===2?32:0
  const sector=sides/count
  const rim=wall.rows[row]
  const circle=Array.from({length:sides},(_,i)=>i/sides)
  const rows=[rim,...Array.from({length:layers},()=>circle)]
  const surface=sleeve(rows)
  const {position,geometry,set}=surface
  const weave=new BufferAttribute(new Float32Array(position.count*2),2)
  geometry.setAttribute('uv',weave)
  for(const [j,knots]of rows.entries())for(const [i,t]of knots.entries()){
    weave.setXY(surface.offset[j]+i,Math.cos(2*Math.PI*(t*count-phase/sector)),j/layers)
  }
  // Adjacent leaflets share the same line of contact until the pressure gate opens.
  const margin=circle.map((t,i)=>{
    const k=(i+sides-phase)%sector
    const reach=Math.abs(2*k/sector-1)
    const joint=i-k+(k<=sector/2?0:sector)
    return {
      base:wall.sample(row,t),seam:wall.sample(row,joint/sides),
      outside:wall.sample(ventricular?wall.rows.length-1:4,t),
      reach,scallop:Math.sin(Math.PI*k/sector),
    }
  })
  const hinge=new Vector3(),closed=new Vector3(),open=new Vector3()
  const tip=new Vector3(),out=new Vector3()
  function update(fraction:number,center:Vector3,normal:Vector3,gap:number){
    const depth=ventricular?Math.min(1,Math.max(0,gap/.0045)):1
    for(let i=0;i<rim.length;i++)set(i,0,out.fromBufferAttribute(wall.position,wall.offset[row]+i))
    for(let i=0;i<sides;i++){
      const {base,seam,outside,reach,scallop}=margin[i]
      base(hinge)
      seam(closed).lerp(center,1-.56*reach)
      const vault=ventricular?.0011*depth:-.00072
      closed.addScaledVector(normal,vault*(1-reach))
      outside(open)
      if(ventricular){
        open.lerp(center,.51+.085*scallop)
        open.addScaledVector(normal,.00125+.0015*scallop)
      }else open.lerp(center,.38+.12*scallop)
      tip.lerpVectors(closed,open,fraction)
      const billow=(ventricular?.00088*depth:.00128)*scallop*(1-.8*fraction)
      for(let j=1;j<=layers;j++){
        const v=j/layers
        out.lerpVectors(hinge,tip,v).addScaledVector(normal,Math.sin(Math.PI*v)*billow)
        const cuff=.22*Math.sin(Math.PI*v**.72)
        out.lerp(center,cuff)
        set(i,j,out)
      }
    }
    surface.end()
  }
  function edge(i:number,p:Vector3) {
    return p.fromBufferAttribute(position,surface.offset[layers]+(phase+i+sides)%sides)
  }
  return {geometry,update,edge,sector,count}
}
