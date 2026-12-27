import { Box3,Vector3,type Mesh } from 'three'
import type { VascularModel } from '../../src/viewer/flow/routes.ts'
import { surface,triangles } from '../alignment/surface.ts'
import { trunks,type Shape,type Segment } from './parts.ts'

export type Joint={from:number,to:number,start:number[],end:number[],gap:number}

const clearance=new Box3(),point=new Vector3(),normal=new Vector3()

function link(a:Shape,b:Shape,from:number,to:number,limit:number):Joint|undefined {
  if(!clearance.copy(a.box).expandByScalar(limit).intersectsBox(b.box))return
  if(a.points.length>b.points.length){
    const reverse=link(b,a,to,from,limit)
    if(reverse)return {from,to,start:reverse.end,end:reverse.start,gap:reverse.gap}
    return
  }
  if(a.box.intersectsBox(b.box)){
    for(const f of a.faces)if(b.wall.junction(f,point)){
      return {from,to,start:point.toArray(),end:point.toArray(),gap:0}
    }
  }
  let gap=limit
  const p=new Vector3(),q=new Vector3()
  for(const v of a.points){
    const d=b.wall.nearest(v,point,normal,gap)
    if(d<gap){
      gap=d
      p.copy(v)
      q.copy(point)
    }
  }
  if(gap===limit)return
  for(let i=0;i<7;i++){
    const d=(i%2?b:a).wall.nearest(i%2?p:q,point,normal,gap)
    if(d>=gap-1e-7)break
    gap=d
    if(i%2)q.copy(point)
    else p.copy(point)
  }
  return {from,to,start:p.toArray(),end:q.toArray(),gap}
}

export function junctions(parts:Segment[],network:VascularModel,skin:Mesh) {
  const pairs:Joint[]=[]
  const primary=trunks(network)
  for(const [i,a]of parts.entries()){
    const liver=a.hepatic||a.label.includes('hepatic artery')
    for(let j=0;j<i;j++){
      const b=parts[j]
      if(a.vein!==b.vein)continue
      const joint=link(a,b,i,j,liver&&(b.hepatic||b.label.includes('hepatic artery'))?76:39)
      if(joint)pairs.push(joint)
    }
    for(const p of primary){
      if(a.vein!==p.vein)continue
      const joint=link(a,p,i,-1-p.b.index,liver&&p.b.index===53?89:39)
      if(joint)pairs.push(joint)
    }
  }
  const envelope=surface(triangles(skin))
  const a=new Vector3(),direction=new Vector3()
  // A short gap can cross the skin between adjacent fingers or toes.
  return pairs.filter(j=>{
    if(!j.gap)return true
    a.fromArray(j.start)
    direction.fromArray(j.end).sub(a).normalize()
    return envelope.distance(a,direction,j.gap)>=j.gap
  })
}
