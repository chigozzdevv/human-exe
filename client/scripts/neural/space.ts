import { Box3, Triangle, Vector3, type Mesh } from 'three'
import type { Body } from '#player'
import { catalog } from '../../src/viewer/atlas/catalog.ts'
import { clearance, route, type Clearance } from '../alignment/path.ts'
import { surface, outerShell, triangles } from '../alignment/surface.ts'
import { peristalsis } from '../../src/viewer/gut/swallow.ts'
import { profile,swallow } from '../../src/simulation/oral.ts'
import { serving } from '../../src/simulation/food/composition.ts'
import { openings } from '../../src/viewer/gut/storage.ts'
import type { fitTract } from '../../src/viewer/gut/fit.ts'
import { posePoint,posture } from '../../src/viewer/muscle/joints.ts'
import { regionalParts } from '../../src/viewer/pelvis/fit.ts'
import { motion } from '../vascular/space.ts'

const directions=Array.from({length:89},(_,i)=>{
  const z=2*i/89-1,r=Math.sqrt(1-z*z),a=i*2.39996323
  return new Vector3(Math.cos(a)*r,z,Math.sin(a)*r)
})

export function swallowingEnvelope(tract:ReturnType<typeof fitTract>){
  const throat=peristalsis(tract)
  const maximum=throat.vertices.map(({p})=>p.clone())
  try{
    for(const input of [profile.serving,serving])for(let j=0;j<10*(input.transitSeconds+1);j++){
      throat.update(swallow(input,j/10).boluses)
      throat.vertices.forEach(({p,center},i)=>{
        if(p.distanceToSquared(center)>maximum[i].distanceToSquared(center))maximum[i].copy(p)
      })
    }
  }finally{throat.slug.dispose()}
  return maximum
}

export function space(body:Body,models:Map<string,Mesh>[],tract:ReturnType<typeof fitTract>,barriers:Triangle[]) {
  const maximum=swallowingEnvelope(tract)
  const solid=models.flatMap((parts,i)=>Array.from(parts).filter(([k])=>k==='skin'||catalog.get(k)?.system==='skeleton'||
    regionalParts.has(k)||['trachea','bronchi','diaphragm','heart','ureter_l','ureter_r'].includes(k)).map(([key,mesh])=>{
      const faces=triangles(mesh)
      const wall=key==='skin'&&body==='female'?outerShell(faces):faces
      return {key,wall,check:!key.startsWith('ureter_')&&(key!=='skin'||body==='female'||i===0),tree:surface(wall),box:new Box3().setFromObject(mesh).applyMatrix4(mesh.matrixWorld.clone().makeScale(1000,1000,1000))}
    }))
  for(const {name,outer}of tract.surfaces.slice(0,2)){
    const at=(j:number)=>(maximum[j]?.clone()??new Vector3().fromBufferAttribute(tract.positions,j)).multiplyScalar(1000)
    const wall:Triangle[]=[]
    for(let j=0;j<outer.length;j+=3)wall.push(new Triangle(at(outer[j]),at(outer[j+1]),at(outer[j+2])))
    for(const ring of openings(outer)){
      const center=ring.reduce((v,j)=>v.add(at(j)),new Vector3()).divideScalar(ring.length)
      for(let j=0;j<ring.length;j++)wall.push(new Triangle(center,at(ring[j]),at(ring[(j+1)%ring.length])))
    }
    const box=new Box3().setFromPoints(wall.flatMap(t=>[t.a,t.b,t.c]))
    solid.push({key:name,wall,check:true,box,tree:surface(wall)})
  }
  if(body==='male') {
    const detailed=solid.find(v=>v.key==='skin')!
    detailed.tree=surface(outerShell(detailed.wall))
  }
  const all=surface(solid.flatMap(v=>v.wall).concat(barriers))
  const moving=motion(models,body)
  const shell=solid.filter(s=>s.key==='skin'&&s.check).flatMap(s=>s.wall).filter(f=>f.a.y>268&&f.a.y<681)
  const knees=[.64,.86,1].map(f=>{
    const limb={hip:-.281*f,knee:.617*f,activation:0}
    const pose=posture(body,{l:limb,r:limb,effort:f,phase:0})
    const moved=new Map<Vector3,Vector3>()
    const transform=(p:Vector3)=>{
      const current=moved.get(p)
      if(current)return current
      const q=posePoint(p.clone().multiplyScalar(.001),pose,'skin').multiplyScalar(1000)
      moved.set(p,q)
      return q
    }
    return {pose,tree:surface(shell.map(t=>new Triangle(transform(t.a),transform(t.b),transform(t.c))))}
  })
  const step=new Vector3()
  const q=new Vector3(),n=new Vector3()
  function blocked(p:Vector3) {
    return solid.some(({box,key,tree,check})=>check&&(key==='skin'?!box.containsPoint(p)||!tree.inside(p):box.containsPoint(p)&&tree.inside(p)))
  }
  const gap:Clearance=(p,r)=>{
    let d=moving(p,all.nearest(p,q,n,r))
    if(p.y>356&&p.y<575)for(const {tree,pose}of knees){
      posePoint(step.copy(p).multiplyScalar(.001),pose,'nerve',step).multiplyScalar(1000)
      d=tree.nearest(step,q,n,d)
    }
    return d
  }
  function lodge(p:Vector3,r:number) {
    if(gap(p,r)>=r&&!blocked(p))return p
    const next=new Vector3()
    for(let i=1;i<44;i++) {
      const d=i*.71
      for(const v of directions){
        next.copy(p).addScaledVector(v,d)
        if(gap(next,r)>=r&&!blocked(next))return next.clone()
      }
    }
    throw Error('No path through tissue at '+p.toArray().map(Math.round))
  }
  function refine(points:Vector3[],r:number,label:string) {
    const output=[points[0]]
    for(let i=1;i<points.length;){
      const first=output.at(-1)!,last=points[i]
      const d=clearance(first,last,gap,r+.26,.47)
      if(d>r){
        output.push(last)
        i++
        continue
      }
      const origin=i-1
      while(i<points.length-1&&(blocked(points[i])||gap(points[i],r+.35)<r+.35||
            clearance(points[i],points[i+1],gap,r+.21,.39)<r))i++
      let arc:ReturnType<typeof route>
      while(!arc){
        const sub=points.slice(origin,i+1)
        if(!blocked(points[i]))for(const radius of [r+.26,Math.max(.68,r*.81),.55]){
          if(gap(first,radius)<radius||gap(points[i],radius)<radius)continue
          arc=route(sub,gap,radius,9000)
          if(arc)break
        }
        if(arc||i===points.length-1)break
        i=Math.min(points.length-1,i+3)
      }
      if(!arc)throw Error('Broken nerve '+label+' '+first.toArray().map(Math.round)+' to '+points[i].toArray().map(Math.round))
      output.push(...arc.sample(Math.ceil(arc.length/1.4)).slice(1))
      i++
    }
    const routePoints=output.filter((p,i)=>i===0||p.distanceTo(output[i-1])>.008)
    const width=routePoints.map(()=>r)
    for(let j=1;j<routePoints.length;j++) {
      const a=routePoints[j-1],b=routePoints[j]
      const d=clearance(a,b,gap,r+.32,.17)
      if(d<.25||blocked(b))throw Error('Nerve collision '+label+' at '+b.toArray().map(Math.round))
      width[j-1]=Math.min(width[j-1],d*.83)
      width[j]=Math.min(width[j],d*.83)
    }
    return {points:routePoints,width}
  }
  return {gap,blocked,lodge,refine}
}
export type Corridor=ReturnType<typeof space>
