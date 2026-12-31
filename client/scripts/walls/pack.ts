import { areas,Crossing,separate } from './contact.ts'
import { surface,vertices } from '../alignment/surface.ts'
import { topology } from './decimate.ts'
import { Box3,Triangle,BufferGeometry, Float32BufferAttribute, Mesh, Vector3 } from 'three'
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
    geometry.userData.regions=regions.map(region=>({...region}))
    mesh.name=name
    return mesh
  }
  return {add,pack,pieces,regions}
}

type Group=ReturnType<typeof empty>

// An open rim needs its neighboring walls resolved within the overview simplification tolerance.
function support(parts:Map<string,Mesh>,changed:Map<string,Set<number>>,open:Region,mesh:Mesh){
  const p=vertices(mesh).slice(open.first,open.first+open.count)
  const box=new Box3().setFromPoints(p).expandByScalar(.63)
  const q=new Vector3(),n=new Vector3()
  for(const [key,part]of parts){
    const regions=part.geometry.userData.regions as Region[]
    if(!regions.some(r=>r.vein!==open.vein))continue
    const xyz=vertices(part)
    let offset=0
    for(const [i,r]of regions.entries()){
      const base=offset
      offset+=r.length
      if(r.vein===open.vein||r.reconstructed||!box.intersectsBox(new Box3().setFromPoints(xyz.slice(r.first,r.first+r.count))))continue
      const indices=part.geometry.index!.array
      const faces:Triangle[]=[]
      for(let j=base;j<offset;j+=3)faces.push(new Triangle(xyz[indices[j]],xyz[indices[j+1]],xyz[indices[j+2]]))
      const wall=surface(faces)
      if(p.some(v=>wall.nearest(v,q,n,.63)<.63))changed.get(key)!.add(i)
    }
  }
}

function mixed(group:Group,high:Group,changed:Set<number>){
  const result=empty()
  for(const [i,r]of group.regions.entries()){
    const part=(changed.has(i)?high:group).pieces[i]
    result.add(part,r.id,r.restored,r.vein,r.reconstructed,r.label)
  }
  return result
}

function fit(name:string,group:Group,frame:ReturnType<typeof anatomy>,changed:Set<number>,high?:Group){
  for(;;){
    const active=changed.size&&high?mixed(group,high,changed):group
    try{return active.pack(name,frame)}catch(error){
      if(!(error instanceof TissueContact))throw error
      if(!high)return active.pack(name,frame,true)
      const previous=changed.size
      for(const [i,r]of active.regions.entries()){
        if(error.indices.some(k=>k>=r.first&&k<r.first+r.count))changed.add(i)
      }
      if(previous===changed.size)return active.pack(name,frame,true)
    }
  }
}

export function archive(body:Body,source:ReturnType<typeof backbone>,coarse:boolean,frame:ReturnType<typeof anatomy>,groups:Map<string,Group>,detail?:Map<string,Group>) {
  const id=(coarse?'overview-':'anatomy-')+body
  const changed=new Map([...groups.keys()].map(key=>[key,new Set<number>()]))
  // Keep enough vertices for vessels to turn around the fitted upper arms at both resolutions.
  if(coarse&&detail&&body==='female'){
    const arms=frame.still.filter(o=>o.key.startsWith('humerus_')).map(o=>o.bounds.clone().expandByScalar(5))
    for(const [key,group]of detail){
      if(!/_arm_|_thorax/.test(key))continue
      for(const [i,piece]of group.pieces.entries()){
        if(piece.points.some(p=>arms.some(box=>box.containsPoint(p))))changed.get(key)!.add(i)
      }
    }
  }
  for(;;){
    const parts=new Map<string,Mesh>()
    for(const [name,group]of groups)parts.set(name,fit(name,group,frame,changed.get(name)!,detail?.get(name)))
    const {after}=bind(body,id,source,parts)
    let before
    try{
      before=separate(id,parts,after,body,frame)
    }catch(error){
      for(const m of parts.values())m.geometry.dispose()
      if(!(error instanceof Crossing)||!coarse||!detail)throw error
      let refined=false
      for(const [key,group]of groups){
        const set=changed.get(key)!,full=detail.get(key)!
        for(const [i,r]of group.regions.entries()){
          if(set.has(i)||full.regions[i].length<=r.length||!error.branches.has(key+'/'+r.id))continue
          set.add(i)
          refined=true
        }
      }
      if(!refined)throw error
      console.log(id,'restoring wall detail for',...error.branches)
      continue
    }
    let repeat=false
    const rims:[Region,Mesh][]=[]
    for(const [key,m]of parts){
      const initial=before.get(key)!
      const set=changed.get(key)!
      for(const [i,size]of areas(m).entries()){
        if(size>0&&Math.abs(size/initial[i]-1)<.1)continue
        const record=groups.get(key)!.regions[i]
        const full=detail?.get(key)?.regions[i]
        if(!full||set.has(i)||full.length<=record.length)throw Error('Excessive wall distortion on '+id+' '+key+' '+(record.id||i))
        // A reduced wall can leave too few vertices to bend around another vessel.
        set.add(i)
        if(topology(groups.get(key)!.pieces[i]).boundary)rims.push([(m.geometry.userData.regions as Region[])[i],m])
        repeat=true
      }
    }
    if(!repeat)return save(body,id,source,parts)
    for(const [r,mesh]of rims)support(parts,changed,r,mesh)
    for(const m of parts.values())m.geometry.dispose()
  }
}

function encode({geometry}:Mesh):Block{
  geometry.computeBoundingBox()
  const {min,max}=geometry.boundingBox!
  const v=geometry.attributes.position.array,i=geometry.index!.array
  const position=MeshoptEncoder.encodeVertexBuffer(new Uint8Array(v.buffer),v.length/3,12)
  const index=MeshoptEncoder.encodeIndexSequence(new Uint8Array(i.buffer),i.length,i.BYTES_PER_ELEMENT)
  return {
    position:Buffer.from(position).toString('base64'),index:Buffer.from(index).toString('base64'),
    count:v.length/3,length:i.length,min:min.toArray(),max:max.toArray(),regions:geometry.userData.regions,
  }
}

function bind(body:Body,id:string,anchors:ReturnType<typeof backbone>,parts:Map<string,Mesh>){
  const branches=guides(body,'explore')
  const walls=new Map([...parts].map(([key,m])=>[key,wall(m)]))
  const records=anchors.map((a,i)=>{
    const edge=branches[i]
    if(a.from!==edge.from||a.to!==edge.to)throw Error('Wrong channel '+i)
    const line=a.stations.map(({p,radius},j)=>({p:p.clone().multiplyScalar(1000),r:radius*1000,source:a.names[a.native[j]]}))
    const record=register(edge,line,walls,false,true)
    record.volume=+a.volumeMl.toFixed(5)
    return record
  })
  parts.get('aorta')!.geometry.userData.anchors=records
  const after=backbone(id,parts)
  for(const [i,line] of anchors.entries()){
    for(const [j,{p}] of line.stations.entries()){
      if(p.distanceTo(after[i].stations[j].p)>1e-9)throw Error('Misplaced vessel binding '+id+' '+i+' '+j)
    }
  }
  return {records,after}
}

function save(body:Body,id:string,source:ReturnType<typeof backbone>,parts:Map<string,Mesh>){
  const {records}=bind(body,id,source,parts)
  const meshes=Object.fromEntries(Array.from(parts,([name,m])=>[name,encode(m)]))
  const data:Archive={source:signature(body),anchors:records,meshes}
  const size=Object.values(meshes).reduce((s,m)=>s+m.length/3,0)
  const content=gzipSync(JSON.stringify(data))
  writeFileSync(folder+'/'+id+'.json.gz',content)
  console.log(id,size,'triangles',records.reduce((s,r)=>s+Math.round(r.observed),0),'mm registered',content.length,'bytes')
  for(const m of parts.values())m.geometry.dispose()
}
