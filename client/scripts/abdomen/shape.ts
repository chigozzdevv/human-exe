import { Box3, Vector3, type Triangle } from 'three'
import type { backbone } from '../../src/viewer/flow/routes.ts'
import { field } from '../alignment/fit.ts'
import { surface } from '../alignment/surface.ts'
import { facets } from '../walls/restore.ts'
import type { Patch } from '../walls/regions.ts'

type Branches=ReturnType<typeof backbone>

export function barrier(key:string,faces:Triangle[]){
  const box=new Box3()
  for(const t of faces)box.expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c)
  return {key,box,hull:surface(faces),nodes:Array.from(new Set(faces.flatMap(t=>[t.a,t.b,t.c])))}
}

export type Barrier=ReturnType<typeof barrier>

export function gland(mesh:Patch,branches:Branches,attached:Vector3[]=[],fixed:Barrier[]=[]){
  const {points}=mesh
  const bounds=new Box3().setFromPoints(points).expandByScalar(9)
  const segments=branches.flatMap(({stations})=>stations.slice(1).flatMap((s,i)=>{
    const t=stations[i],a=t.p.clone().multiplyScalar(1000),b=s.p.clone().multiplyScalar(1000)
    if(!bounds.intersectsBox(new Box3().setFromPoints([a,b])))return []
    const count=Math.ceil(a.distanceTo(b)/.35)
    return Array.from({length:count},(_,j)=>{
      const u=j/count
      return {p:new Vector3().lerpVectors(a,b,u),r:1000*(t.radius+(s.radius-t.radius)*u)+.62}
    })
  }))
  const arc=facets(mesh),near=fixed.filter(w=>w.box.intersectsBox(bounds))
  const q=new Vector3(),n=new Vector3(),out=new Vector3()
  const forward=near.flatMap(w=>w.nodes.filter(p=>bounds.containsPoint(p)))
  for(let i=0;i<36;i++){
    const walls=surface(arc)
    const push=field(i<12?6.5:i<26?4.25:2.35)
    let worst=0
    for(const {p,r}of segments){
      const gap=walls.nearest(p,q,n,r+4)
      if(gap>=r+4)continue
      const depth=walls.inside(p)?r+gap:r-gap
      if(depth<=0)continue
      worst=Math.max(worst,depth)
      out.subVectors(q,p).normalize()
      if(out.dot(n)>0)out.negate()
      if(out.lengthSq()<.5)out.copy(n).negate()
      push.move(q,out.multiplyScalar(Math.min(.42,.92*depth)))
    }
    for(const p of forward){
      const gap=walls.nearest(p,q,n,5)
      if(gap>=5||gap>.22&&out.subVectors(p,q).dot(n)>=0)continue
      const depth=.22+(walls.inside(p)?gap:-gap)
      if(depth<=0)continue
      worst=Math.max(depth,worst)
      push.move(q,n.multiplyScalar(-Math.min(.37,depth)))
    }
    for(const {box,hull} of near) {
      const move=(p:Vector3)=>{
        if(box.distanceToPoint(p)>.21)return false
        const gap=hull.nearest(p,q,n,12)
        if(gap>=12)return false
        out.subVectors(p,q).normalize()
        const inside=out.dot(n)<0&&hull.inside(p)
        const depth=.21+(inside?gap:-gap)
        if(depth<=0)return false
        worst=Math.max(worst,depth)
        if(inside)out.negate()
        if(out.dot(n)<0||gap<.0001)out.copy(n)
        push.move(p,out.multiplyScalar(Math.min(.54,depth)))
        return true
      }
      for(const p of points)move(p)
      const v=new Vector3()
      for(const t of arc){
        if(!box.intersectsTriangle(t)||!hull.intersects(t))continue
        const ends=[t.a,t.b,t.c]
        for(let j=0;j<3;j++)for(let k=1;k<6;k++)move(v.lerpVectors(ends[j],ends[(j+1)%3],k/6))
      }
    }
    if(worst<.04)break
    for(const p of points)push.apply(p)
    for(const p of attached)push.apply(p)
  }
  return mesh
}
