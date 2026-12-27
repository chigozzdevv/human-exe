import { Box3, Triangle, Vector3 } from 'three'
import { surface } from '../alignment/surface.ts'
import { loft } from '../alignment/solid.ts'
import { reference, type ReferenceMesh } from '../reference.ts'
import type { Canal,Level } from './canal.ts'

function section(part:ReferenceMesh){
  const {positions,indices}=part
  const vertices=Array.from({length:positions.length/3},(_,j)=>new Vector3().fromArray(positions,3*j).multiplyScalar(1000))
  const bounds=new Box3().setFromPoints(vertices)
  const triangles:Triangle[]=[]
  for(let i=0;i<indices.length;i+=3)triangles.push(new Triangle(vertices[indices[i]],vertices[indices[i+1]],vertices[indices[i+2]]))
  const wall=surface(triangles)
  const slice=(v:number,sides:number)=>{
    const y=bounds.max.y*(1-v)+bounds.min.y*v
    const directions=Array.from({length:sides},(_,j)=>new Vector3(Math.cos(j*2*Math.PI/sides),0,Math.sin(j*2*Math.PI/sides)))
    const ring=new Box3()
    const p=new Vector3()
    for(const {a,b,c}of triangles) {
      if(y>Math.max(a.y,b.y,c.y)||y<Math.min(a.y,b.y,c.y))continue
      for(const [u,v]of [[a,b],[b,c],[c,a]]) {
        if((u.y>y)===(v.y>y))continue
        ring.expandByPoint(p.lerpVectors(u,v,(y-u.y)/(v.y-u.y)))
      }
    }
    if(ring.isEmpty())return
    const best=ring.getCenter(p)
    for(let k=0;k<2;k++)for(let i=0;i<2;i++){
      const a=directions[i*sides/4],b=directions[(i+2)*sides/4]
      const offset=.5*(wall.distance(best,a)-wall.distance(best,b))
      if(Number.isFinite(offset))best.addScaledVector(a,offset)
    }
    const radii=directions.map(d=>wall.distance(best,d))
    for(const [j,x]of radii.entries())if(!Number.isFinite(x)){
      const a=radii[(j+sides-1)%sides],b=radii[(j+1)%sides]
      if(!Number.isFinite(a+b))return
      radii[j]=(a+b)*.5
    }
    return directions.map((d,i)=>d.multiplyScalar(radii[i]))
  }
  return {bounds,slice}
}

const labels=['C1','C2','C3','C4','C5','C6','C7','C8',...Array.from({length:12},(_,i)=>'T'+(1+i)),
  'L1','L2','L3','L4','L5','S1','S2','S3','S4','S5']

export function cord(referencePath:string,canal:Canal){
  const {body,top,end,center,aperture}=canal
  const cells=reference(referencePath,body).select(name=>name.includes('spinal_cord')).map(section)
    .sort((a,b)=>b.bounds.max.y-a.bounds.max.y)
  if(cells.length!==(body==='female'?29:30))throw Error('Incomplete spinal reference')
  const levels={} as Record<Level,number>
  const sections:Vector3[][]=[]
  const sides=24
  const border=(i:number)=>i===0?cells[0].bounds.max.y:i===cells.length?cells.at(-1)!.bounds.min.y:
    (cells[i-1].bounds.min.y+cells[i].bounds.max.y)/2
  const map=(s:number)=>{
    const junction=border(8)
    const thorax=body==='female'?1360:1455
    return s>junction?thorax+(top-thorax)*(s-junction)/(border(0)-junction):
      end+(thorax-end)*(s-border(cells.length))/(junction-border(cells.length))
  }
  for(const [i,cell]of cells.entries()){
    const upper=border(i),lower=border(i+1)
    const label=labels[i]
    if(/^(C[3-8]|T1|L[2-5]|S[1-3])$/.test(label))levels[label as Level]=map((upper+lower)/2)
    const count=Math.max(4,Math.ceil((upper-lower)/2.1))
    for(let j=0;j<count;j++){
      const t=(j+.5)/count
      const y=map(upper+(lower-upper)*t)
      const p=center(y)
      const ring=cell.slice(.11+.78*t,sides)??cell.slice(.26+.48*t,sides)??cell.slice(.5,sides)
      if(!ring||ring.some(r=>!Number.isFinite(r.length())))throw Error('Empty cord slice '+label+' '+j)
      const {rx,rz}=aperture(y)
      let scale=1
      for(const v of ring)scale=Math.min(scale,.872/Math.hypot(v.x/rx,v.z/rz))
      sections.push(ring.map(v=>v.multiplyScalar(scale).add(p)))
    }
  }
  const shape=sections.map((r,i)=>r.map((v,j)=>{
    const p=v.clone(),q=center(v.y)
    let total=1
    for(const offset of [-2,-1,1,2]){
      const near=sections[i+offset]?.[j]
      if(!near)continue
      const weight=Math.abs(offset)===1?.68:.21
      p.addScaledVector(near.clone().sub(center(near.y)).add(q),weight)
      total+=weight
    }
    return p.divideScalar(total)
  }))
  const endCap=shape.at(-1)!.map(p=>p.clone().lerp(center(end),.82).setY(end))
  shape.push(endCap)
  return {levels,solid:loft(shape)}
}
