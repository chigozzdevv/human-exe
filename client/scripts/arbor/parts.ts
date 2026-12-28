import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Box3,Vector3,type Mesh, type Triangle } from 'three'
import type { Anatomy } from '../../src/viewer/atlas/assets.ts'
import type { WallRegion } from '../../src/viewer/flow/walls.ts'
import type { VascularModel } from '../../src/viewer/flow/routes.ts'
import { vertices,triangles,surface } from '../alignment/surface.ts'
import { registry } from './reference.ts'

export type Shape=ReturnType<typeof shape>
export type Segment=ReturnType<typeof identify>[number]
type Branch=VascularModel['branches'][number]

function shape(points:Vector3[],faces:Triangle[]) {
  const box=new Box3().setFromPoints(points)
  return {box,points,faces,wall:surface(faces.slice())}
}

function shell(mesh:Mesh) {
  const points=vertices(mesh),faces=triangles(mesh,points),index=mesh.geometry.index!.array
  const blocks=mesh.geometry.userData.regions as WallRegion[]
  let at=0
  return blocks.map(record=>{
    const {first,count,length}=record
    const start=at
    at+=length
    const slice=shape(points.slice(first,first+count),faces.slice(start/3,at/3))
    return {...slice,indices:index.slice(start,at),record,key:mesh.name}
  })
}

function kind(b:Branch){
  if(b.pool==='heart'||b.pool==='bed')return
  if(b.pool==='pulmonary'){
    if(b.from.endsWith('Lung'))return
    return b.to==='la'
  }
  return b.pool==='vein'
}

export function identify(atlas:Anatomy,file:string,path:string){
  const lineage=registry(file)
  const liver=surface(triangles(atlas.parts.get('liver')!))
  const network=atlas.vessels!
  const bound=new Map<WallRegion,Map<number,number[]>>()
  for(const b of network.branches) {
    const vein=kind(b)
    for(const [j,v]of b.stations.entries()){
      if(!v.wall||v.wall.vein!==vein)continue
      const currents=bound.get(v.wall)??new Map<number,number[]>()
      const stations=currents.get(b.index)??[]
      stations.push(j)
      currents.set(b.index,stations)
      bound.set(v.wall,currents)
    }
  }
  return [...atlas.parts.values()].filter(p=>p.geometry.userData.regions).flatMap(shell).map((block,i)=>{
    const {record}=block
    const branches=bound.get(record)??new Map<number,number[]>()
    const label=record.label||(record.id?readFileSync(join(path,record.id+'.obj'),'utf8').match(/^# English name : *(.*)$/m)?.[1].trim():'')||''
    const vein=record.vein
    const hepatic=block.key==='arteries_abdomen'&&!label&&block.points.filter(p=>liver.inside(p)).length>block.points.length*.4
    const tree=lineage(label,vein)
    const area=block.faces.reduce((sum,f)=>sum+f.getArea(),0)
    const p=block.box.getSize(new Vector3())
    const radius=Math.max(.086,Math.min(4.1,area/(2*Math.PI*p.length())))
    return {...block,i,label,vein,hepatic,tree,branches,radius}
  })
}

export function trunks(model:VascularModel) {
  const points=vertices(model.fluid)
  const bins=model.branches.map(()=>[] as Triangle[])
  for(const [i,t]of triangles(model.fluid,points).entries())bins[model.labels[i]].push(t)
  return model.branches.flatMap(b=>{
    const vein=kind(b)
    if(vein===undefined)return []
    const fs=bins[b.index]
    const set=new Set<Vector3>()
    for(const face of fs)set.add(face.a).add(face.b).add(face.c)
    const side=vein?(b.to==='portal'||b.from==='portal'?2:1):0
    return [{...shape([...set],fs),b,vein,side}]
  })
}
