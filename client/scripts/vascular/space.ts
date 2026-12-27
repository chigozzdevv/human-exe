import { Box3, Triangle, Vector3, Mesh } from 'three'
import type { Body } from '#player'
import { catalog } from '../../src/viewer/atlas/catalog.ts'
import { registerChest,sourceChest } from '../alignment/airways.ts'
import { posture, posePoint } from '../../src/viewer/muscle/joints.ts'
import { registerFrame } from '../../src/viewer/atlas/registration.ts'
import { fitTract } from '../../src/viewer/gut/fit.ts'
import { openings } from '../../src/viewer/gut/storage.ts'
import { referenceTract } from '../tract.ts'
import { clearance, route, type Clearance } from '../alignment/path.ts'
import { outerShell, surface, triangles, vertices } from '../alignment/surface.ts'
import type { Guide, Section } from './fit.ts'

async function barriers(models:Map<string,Mesh>[],body:Body,outlet:Section) {
  const organs=['gallbladder','bladder','trachea','bronchi','diaphragm']
  const structures:Triangle[]=[]
  const regions:Array<(p:Vector3)=>boolean>=[]
  const lungRegions:Array<(p:Vector3)=>boolean>=[]
  const lungs:Triangle[]=[]
  const append=(faces:Triangle[],lung=false)=>{
    const bounds=new Box3()
    for(const f of faces)bounds.expandByPoint(f.a).expandByPoint(f.b).expandByPoint(f.c)
    const hull=surface(faces)
    const list=lung?lungRegions:regions
    list.push(p=>bounds.containsPoint(p)&&hull.inside(p))
    for(const f of faces)(lung?lungs:structures).push(f)
  }
  for(const parts of models)for(const [key,m] of parts) {
    if(catalog.get(key)?.system!=='skeleton'&&!organs.includes(key))continue
    registerFrame(body,key,m.geometry,m.matrixWorld)
    append(triangles(m))
  }
  const raw=sourceChest(body)
  for(const parts of models) {
    for(const name of ['lung_r','lung_l'])append(triangles(parts.get(name)!),true)
    const bounds=new Map(Array.from(parts,([k,m])=>[k,new Box3().setFromObject(m)]))
    const chest=await registerChest(raw,{id:body,bounds})
    for(const {key,geometry} of chest.surfaces){
      const part=new Mesh(geometry)
      append(triangles(part),key.startsWith('lung_'))
      for(const material of [part.material].flat())material.dispose()
      geometry.dispose()
    }
    chest.release()
  }
  const scaffold=referenceTract()
  const gut=fitTract(body,scaffold,{p:outlet.p.clone().multiplyScalar(.001),radius:.00125})
  const points:Vector3[]=[]
  const at=(i:number)=>points[i]??=new Vector3().fromBufferAttribute(gut.positions,i).multiplyScalar(1000)
  for(const indices of gut.groups.slice(4)){
    const faces:Triangle[]=[]
    for(let i=0;i<indices.length;i+=3)faces.push(new Triangle(at(indices[i]),at(indices[i+1]),at(indices[i+2])))
    for(const ring of openings(indices)){
      const center=ring.reduce((v,j)=>v.add(at(j)),new Vector3()).divideScalar(ring.length)
      for(const [i,j] of ring.entries())faces.push(new Triangle(center,at(j),at(ring[(i+1)%ring.length])))
    }
    append(faces)
  }
  for(const part of gut.surfaces)part.geometry.dispose()
  return {interior:structures,inside:(p:Vector3)=>regions.some(has=>has(p)),
    lungs,parenchyma:(p:Vector3)=>lungRegions.some(has=>has(p))}
}

export function motion(models:Map<string,Mesh>[],body:Body) {
  const structures=models.flatMap(model=>Array.from(model).filter(([key])=>/^(lower_leg|patella|femur|foot)_[lr]$/.test(key)))
  const steps=[.44,.73,1].map(r=>{
    const leg={hip:-.281*r,knee:.617*r,activation:0}
    const pose=posture(body,{l:leg,r:leg,effort:1,phase:0})
    const solid=structures.map(([k,g])=>{
      const pts=vertices(g).map(p=>posePoint(p.multiplyScalar(.001),pose,k,p).multiplyScalar(1000))
      return {faces:triangles(g,pts),box:new Box3().setFromPoints(pts)}
    })
    const hulls=solid.map(({faces,box})=>({box,hull:surface(faces)}))
    const probe=surface(solid.flatMap(s=>s.faces))
    return {pose,hulls,probe}
  })
  const q=new Vector3(),n=new Vector3(),v=new Vector3()
  const free:Clearance=(p,limit)=>{
    if(p.y>588||p.y>136&&p.y<366)return limit
    let min=limit
    for(const {pose,hulls,probe}of steps) {
      posePoint(v.copy(p).multiplyScalar(.001),pose,'vessels',v).multiplyScalar(1000)
      const gap=probe.nearest(v,q,n,min)
      if(gap<min){
        if(hulls.some(b=>b.box.containsPoint(v)&&b.hull.inside(v)))return 0
        min=gap
      }
    }
    return min
  }
  return free
}

function reroute(line:Section[],room:Clearance,edge:Guide,inside:(p:Vector3)=>boolean) {
  const n=line.length-1
  const blocked=new Set<number>()
  for(let i=0;i<n;i++){
    const a=line[i],b=line[i+1]
    const safe=Math.min(2.2,Math.max(.9,a.r,b.r)+.12)
    if(inside(a.p)||clearance(a.p,b.p,room,safe+.01,.48)<safe)for(let k=Math.max(0,i-4);k<=Math.min(n-1,i+4);k++)blocked.add(k)
  }
  let end=n
  while(end>0) {
    if(!blocked.has(end-1)){end--;continue}
    let start=end-1
    while(start&&blocked.has(start-1))start--
    const source=line.slice(start,end+1).map(s=>s.p)
    const max=Math.min(2.12,room(source[0],3)-.01,room(source.at(-1)!,3)-.01)
    let result:ReturnType<typeof route>
    for(const radius of [max,1.46,1.03,.74]) {
      if(radius>max||radius<.46)continue
      result=route(source,room,radius,5000)
      if(result)break
    }
    if(!result)throw Error('Insufficient clearance for '+edge.name+' '+start+'–'+end+' '+max)
    const count=Math.max(end-start,Math.ceil(result.length/2.4))
    const next=result.sample(count).slice(1,-1).map((p,i)=>{
      const s=line[start+Math.round((i+1)*(end-start)/count)]
      return {p,r:s.r,source:p.distanceTo(s.p)<.75?s.source:''}
    })
    line.splice(start+1,end-start-1,...next)
    end=start
  }
  for(let i=1;i<line.length-1;i++){
    const a=line[i-1].p,b=line[i].p,c=line[i+1].p
    if(a.clone().sub(b).angleTo(c.clone().sub(b))>1.17)continue
    if(clearance(a,c,room,.82,.20)<.8)continue
    line.splice(i,1)
    i=Math.max(0,i-2)
  }
}

export async function fitSpace(lines:Section[][],edges:Guide[],models:Map<string,Mesh>[],body:Body) {
  const outlet=lines[edges.findIndex(e=>e.from==='gut')][0]
  const {interior,inside,lungs,parenchyma}=await barriers(models,body,outlet)
  for(const parts of models)interior.push(...outerShell(triangles(parts.get('skin')!)))
  const obstacles=surface(interior)
  const q=new Vector3(),normal=new Vector3()
  const lobes=surface(lungs)
  const pulmonary:Clearance=(p,limit)=>obstacles.nearest(p,q,normal,limit)
  const systemic:Clearance=(p,limit)=>lobes.nearest(p,q,normal,pulmonary(p,limit))
  const articulated=motion(models,body)
  const moving:Clearance=(p,limit)=>articulated(p,systemic(p,limit))
  const fields=edges.map(e=>e.pool==='pulmonary'||e.to==='la'?pulmonary:
    /(?:Ankle|Foot)$/.test(e.from)||e.to.endsWith('Foot')?moving:systemic)
  for(const [i,line] of lines.entries())
    reroute(line,fields[i],edges[i],p=>inside(p)||(fields[i]===systemic&&parenchyma(p)))
  return ()=>{
    for(const [i,line] of lines.entries())for(let k=1;k<line.length;k++) {
      const a=line[k-1],b=line[k]
      const free=clearance(a.p,b.p,fields[i],10,.15)
      if(free<.16)throw Error('Obstruction at '+edges[i].name+' '+k+' '+free)
      a.r=Math.min(a.r,free*.84)
      b.r=Math.min(b.r,free*.84)
    }
  }
}
