import { BufferGeometry, Float32BufferAttribute, Mesh, Vector3 } from 'three'
import { MeshoptEncoder } from 'meshoptimizer'
import { writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import type { Body } from '#player'
import { backbone } from '../../src/viewer/flow/routes.ts'
import { register } from '../vascular/bind.ts'
import { guides } from '../vascular/seeds.ts'
import { fitPatch,TissueContact, type anatomy } from '../alignment/space.ts'
import { wall } from '../vascular/wall.ts'
import { folder, signature, type Archive, type Block, type Region } from './archive.ts'
import type { Patch } from './regions.ts'

await MeshoptEncoder.ready

export function empty() {
  const pieces:Patch[]=[]
  const points:Vector3[]=[],faces:number[]=[],regions:Region[]=[]
  function add({points:p,faces:f}:Patch,id:string,restored:boolean,vein:boolean,reconstructed=false,label?:string){
    if(!f.length)return
    pieces.push({points:p,faces:f})
    regions.push({id,label,restored,vein,reconstructed,first:points.length,count:p.length,length:f.length})
    const offset=points.length
    for(const i of f)faces.push(i+offset)
    for(const v of p)points.push(v)
  }
  function pack(name:string,frame:ReturnType<typeof anatomy>,retry=false){
    const geometry=new BufferGeometry()
    geometry.setAttribute('position',new Float32BufferAttribute(points.flatMap(p=>p.toArray().map(n=>n*.001)),3))
    geometry.setIndex(faces)
    const mesh=new Mesh(geometry)
    const moves=fitPatch(name,mesh,frame,retry)
    if(moves)console.log(name,moves,'adjustments')
    geometry.computeBoundingBox()
    const {min,max}=geometry.boundingBox!
    const v=geometry.attributes.position.array,i=geometry.index!.array
    const position=MeshoptEncoder.encodeVertexBuffer(new Uint8Array(v.buffer),v.length/3,12)
    const index=MeshoptEncoder.encodeIndexSequence(new Uint8Array(i.buffer),i.length,i.BYTES_PER_ELEMENT)
    const info:Block={
      position:Buffer.from(position).toString('base64'),index:Buffer.from(index).toString('base64'),
      count:v.length/3,length:i.length,min:min.toArray(),max:max.toArray(),regions,
    }
    return {mesh,info}
  }
  return {add,pack,pieces,regions}
}

type Group=ReturnType<typeof empty>

function fit(name:string,group:Group,frame:ReturnType<typeof anatomy>,high?:Group){
  let active=group
  const changed=new Set<number>()
  for(;;){
    try{return active.pack(name,frame)}catch(error){
      if(!(error instanceof TissueContact))throw error
      if(!high)return active.pack(name,frame,true)
      const previous=changed.size
      for(const [i,r]of active.regions.entries()){
        if(error.indices.some(k=>k>=r.first&&k<r.first+r.count))changed.add(i)
      }
      if(previous===changed.size)return active.pack(name,frame,true)
      active=empty()
      for(const [i,r]of group.regions.entries()){
        const part=(changed.has(i)?high:group).pieces[i]
        active.add(part,r.id,r.restored,r.vein,r.reconstructed,r.label)
      }
    }
  }
}

export function archive(body:Body,source:ReturnType<typeof backbone>,coarse:boolean,frame:ReturnType<typeof anatomy>,groups:Map<string,ReturnType<typeof empty>>,detail?:Map<string,ReturnType<typeof empty>>) {
  const id=(coarse?'overview-':'anatomy-')+body
  const parts=new Map<string,Mesh>()
  const meshes:Record<string,Block>={}
  for(const [name,group]of groups) {
    const {mesh,info}=fit(name,group,frame,detail?.get(name))
    mesh.name=name
    parts.set(name,mesh)
    meshes[name]=info
  }
  save(body,id,source,parts,meshes)
}

export function save(body:Body,id:string,source:ReturnType<typeof backbone>,parts:Map<string,Mesh>,meshes:Record<string,Block>) {
  const branches=guides(body,'explore'),anchors=source
  const walls=new Map([...parts].map(([key,m])=>[key,wall(m)]))
  const records=anchors.map((a,i)=>{
    const edge=branches[i]
    if(a.from!==edge.from||a.to!==edge.to)throw Error('Wrong channel '+i)
    const line=a.stations.map(({p,radius},j)=>({p:p.clone().multiplyScalar(1000),r:radius*1000,source:a.names[a.native[j]]}))
    const record=register(edge,line,walls,false,true)
    record.volume=+a.volumeMl.toFixed(5)
    return record
  })
  const data:Archive={source:signature(body),anchors:records,meshes}
  parts.get('aorta')!.geometry.userData.anchors=records
  const after=backbone(id,parts)
  for(const [i,line] of anchors.entries()){
    for(const [j,{p}] of line.stations.entries()){
      if(p.distanceTo(after[i].stations[j].p)>1e-9)throw Error('Misplaced vessel binding '+id+' '+i+' '+j)
    }
  }
  const size=Object.values(meshes).reduce((s,m)=>s+m.length/3,0)
  const content=gzipSync(JSON.stringify(data))
  writeFileSync(folder+'/'+id+'.json.gz',content)
  console.log(id,size,'triangles',records.reduce((s,r)=>s+Math.round(r.observed),0),'mm registered',content.length,'bytes')
  for(const m of parts.values())m.geometry.dispose()
}
