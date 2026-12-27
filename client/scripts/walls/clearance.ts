import { Box3, Vector3 } from 'three'
import type { Triangle } from 'three'
import { backbone } from '../../src/viewer/flow/routes.ts'
import { facets } from './restore.ts'
import type { Patch } from './regions.ts'

type Sphere={center:Vector3,r:number}
const cell=(v:number)=>Math.floor(v/5)
const hash=(i:number,j:number,k:number)=>i+2048*(j+2048*k)
type Grid=Map<number,Sphere[]>
const low=new Vector3(),high=new Vector3()

function visit(a:Vector3,b:Vector3,callback:(key:number)=>void) {
  for(let i=cell(a.x);i<=cell(b.x);i++)for(let j=cell(a.y);j<=cell(b.y);j++)for(let k=cell(a.z);k<=cell(b.z);k++)callback(hash(i,j,k))
}

export function clearances(lines:ReturnType<typeof backbone>){
  const grids=new Map<string,Grid>()
  for(const {stations,native,names}of lines){
    for(const [i,index]of native.entries()){
      if(index<0)continue
      const key=names[index],a=stations[i],b=stations[i+1]
      const length=a.p.distanceTo(b.p)*1000
      const n=Math.ceil(length/.21)
      const grid=grids.get(key)??new Map<number,Sphere[]>()
      grids.set(key,grid)
      for(let j=0;j<=n;j++){
        const center=new Vector3().lerpVectors(a.p,b.p,j/n).multiplyScalar(1000)
        const wall=1000*(a.radius+(b.radius-a.radius)*j/n)
        const r=wall+.035+.53*(length+1000*Math.abs(b.radius-a.radius))/n
        const sphere={center,r}
        visit(low.copy(center).addScalar(-r),high.copy(center).addScalar(r),key=>{
          const entries=grid.get(key)??[]
          entries.push(sphere)
          grid.set(key,entries)
        })
      }
    }
  }
  return grids
}

function passes(mesh:Patch,grid:Grid) {
  const bounds=new Box3().setFromPoints(mesh.points)
  for(let i=cell(bounds.min.x);i<=cell(bounds.max.x);i++)
    for(let j=cell(bounds.min.y);j<=cell(bounds.max.y);j++)
      for(let k=cell(bounds.min.z);k<=cell(bounds.max.z);k++)if(grid.has(hash(i,j,k)))return true
  return false
}

// A shell must clear the swept column between stations, including the radius change.
export function expand(mesh:Patch,grid?:Grid) {
  if(!grid||!passes(mesh,grid))return
  let faces=facets(mesh)
  const sample=new Vector3(),best=new Vector3()
  for(let n=0;n<12;n++){
    const moves=new Map<Vector3,Vector3>()
    function check(t:Triangle){
      const {a,b,c}=t
      const u=low.copy(a).min(b).min(c)
      const v=high.copy(a).max(b).max(c)
      best.setScalar(0)
      let distance=0
      visit(u,v,key=>{
        const candidates=grid!.get(key)
        if(!candidates)return
        for(const {r,center} of candidates) {
          if(center.x+r<u.x||center.y+r<u.y||center.z+r<u.z||center.x-r>v.x||center.y-r>v.y||center.z-r>v.z)continue
          const d=t.closestPointToPoint(center,sample).sub(center).length()
          if(r-d<=distance)continue
          distance=r-d
          best.copy(sample).normalize()
        }
      })
      if(distance<=.001)return
      best.multiplyScalar(Math.min(.48,distance+.012))
      for(const p of [a,b,c])if((moves.get(p)?.lengthSq()??0)<best.lengthSq())moves.set(p,best.clone())
    }
    for(const t of faces)check(t)
    if(!moves.size)return
    for(const [p,d] of moves)p.add(d)
    faces=facets(mesh).filter(t=>moves.has(t.a)||moves.has(t.b)||moves.has(t.c))
  }
}
