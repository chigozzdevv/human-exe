import { readFileSync } from 'node:fs'
import { Box3, BufferGeometry, CatmullRomCurve3, DoubleSide, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ease } from '../../src/viewer/atlas/journey.ts'
import { gunzipSync } from 'node:zlib'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { clearance } from '../pleura/clearance.ts'
import { pleura } from '../pleura/archive.ts'
import { unpack } from '../pleura/lumen.ts'
import { withinRibs } from './register.ts'
import type { ReferenceMesh } from '../reference.ts'
import { encodeMesh,meshParts } from '../glb.ts'

type Route={name:string,points:[number,number,number,number][]}
const center=(b:Box3)=>b.getCenter(new Vector3())
const size=(b:Box3)=>b.getSize(new Vector3())

type Reference={id:string,bounds:Map<string,Box3>}
function registration(a:Reference,from:Box3,paths:Route[]) {
  const left=a.bounds.get('lung_l')!,right=a.bounds.get('lung_r')!
  const to=right.clone().union(left)
  to.min.y=left.min.y
  const scale=size(to).divide(size(from))
  const shift=center(to).sub(center(from).multiply(scale))
  const common=paths[0].points.findIndex(([x,y,z],i)=>paths.some(p=>{
    const v=p.points[i]
    return v[0]!==x || v[1]!==y || v[2]!==z
  }))
  const trachea=a.bounds.get('trachea')!
  const entry=paths[0].points
  const start=new Vector3().fromArray(entry[0]),fork=new Vector3().fromArray(entry[common-1])
  const top=center(trachea).setY(trachea.max.y-.007)
  top.z=trachea.max.z-.006
  const lower=center(a.bounds.get('bronchi')!).setX(0).setY(trachea.min.y+.006)
  lower.z+=.0095
  const v=new Vector3(),offset=new Vector3()
  const female=a.id.endsWith('female')
  const floor=female?1.218:1.287
  function mediastinum(p:Vector3,side:number,amount=1) {
    const lower=1-ease(p.y,floor,floor+.084)
    const rear=1-ease(p.z,-.016,.033)
    const taper=1-ease(Math.abs(p.x),.015,.088)
    const apex=ease(p.y,floor+.018,floor+.1)
    const offset=side<0?(-.008-.012*lower)*rear:(female?.011:.021)*(.72+.28*rear)
    p.x+=amount*taper*offset
    p.z-=amount*apex*ease(p.z,-.046,.019)*(female?.025:.013)
    p.y-=amount*apex*ease(Math.abs(p.x),.046,.11)*(female?.035:.021)
    return p
  }
  function fit(p:Vector3,airway:boolean,side=0) {
    if(!airway) {
      const seed=p.multiply(scale).add(shift)
      if(!female)return withinRibs(mediastinum(seed,side),female,false)
      const rest=seed.clone()
      withinRibs(mediastinum(seed,side),female,false)
      seed.lerp(rest,.58*ease(seed.y,floor+.022,floor+.076))
      seed.lerp(rest,ease(seed.y,floor+.051,floor+.093))
      if(side>0){
        const band=ease(seed.y,1.188,1.226)*(1-ease(seed.y,1.242,1.292))
        seed.z-=.61*band*(1-ease(seed.x,.049,.084))*Math.max(0,seed.z-.002)
      }
      return seed
    }
    const u=Math.max(0,Math.min(1,(p.y-fork.y)/(start.y-fork.y)))
    v.lerpVectors(fork,start,u)
    const taper=1-ease(p.distanceTo(v),.014,.058)
    offset.lerpVectors(lower,top,u).sub(v.multiply(scale).add(shift))
    p.multiply(scale).add(shift).addScaledVector(offset,taper)
    return withinRibs(mediastinum(p,Math.sign(p.x),1-taper),female,true)
  }
  return {fit,common}
}

export async function registerChest(data:ArrayBuffer,a:Reference) {
  const {scene}=await new GLTFLoader().parseAsync(data,'')
  const paths=scene.userData.paths as Route[]
  const extensions=scene.userData.extensions as Route[]
  const meshes=scene.children.filter((o):o is Mesh=>o instanceof Mesh)
  const segments=meshes.filter(m=>m.name.includes('bronchopulmonary'))
  if(segments.length!==20 || paths.length!==20) throw Error('Incomplete lung reference')
  const box=new Box3()
  for(const m of segments) box.union(m.geometry.boundingBox!)
  const probe=new MeshBasicMaterial({side:DoubleSide})
  const {fit,common}=registration(a,box,paths)
  const groups=new Map<string,BufferGeometry[]>()
  for(const m of meshes) {
    for(const mat of [m.material].flat())if(mat!==probe)mat.dispose()
    m.material=probe
    const lobe=segments.includes(m)
    const p=new Vector3(),pos=m.geometry.attributes.position
    for(let i=0;i<pos.count;i++) {
      fit(p.fromBufferAttribute(pos,i),!lobe,m.name.startsWith('right')?-1:1)
      pos.setXYZ(i,p.x,p.y,p.z)
    }
    m.geometry.computeBoundingBox()
    m.geometry.computeBoundingSphere()
    m.geometry.computeVertexNormals()
    const name=lobe ? m.name.startsWith('right')?'lung_r':'lung_l' :
      m.name.includes('cartilage')?'cartilage':m.name==='trachea'||m.name==='carina'?'trachea':'bronchi'
    const list=groups.get(name)??[]
    list.push(m.geometry)
    groups.set(name,list)
  }
  const surfaces=Array.from(groups,([key,list])=>{
    const geometry=mergeGeometries(list)
    geometry.userData={...list[0].userData}
    return {key,geometry}
  })
  const airways=[...paths,...extensions].map(({name,points})=>{
    const markers=points.map(raw=>fit(new Vector3().fromArray(raw),true))
    const path=new CatmullRomCurve3(markers)
    path.arcLengthDivisions=512
    const side=markers.at(-1)!.x<0?'right':'left'
    if(name!=='bronchus'&&!name.startsWith(side)) throw Error('Incorrect lung side for '+name)
    return {name,side,path,markers,radius:points.map(v=>v[3])}
  })
  function release(){
    for(const m of meshes)m.geometry.dispose()
    probe.dispose()
  }
  return {surfaces,airways,segments,common,release}
}


export function sourceChest(body:string) {
  const data=readFileSync('../studio/assets/interiors/chest-'+body+'.glb')
  return Uint8Array.from(data).buffer
}

export async function airwayPack(raw:Buffer,body:string,high=gunzipSync(readFileSync('assets/anatomy-'+body+'.bin.gz'))) {
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const {scene}=await loader.parseAsync(Uint8Array.from(high).buffer,'')
  scene.updateMatrixWorld(true)
  const bounds=new Map<string,Box3>()
  scene.traverse(m=>{
    if(!(m instanceof Mesh))return
    const ref=m.userData.referenceBounds
    const box=ref?new Box3(new Vector3().fromArray(ref),new Vector3().fromArray(ref,3)):
      m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)
    bounds.set(m.name,box)
    m.geometry.dispose()
    for(const mat of [m.material].flat())mat.dispose()
  })
  const prepared=await registerChest(Uint8Array.from(raw).buffer,{id:body,bounds})
  try {
    const airways=prepared.airways.map(({name,side,markers,radius})=>({name,side,markers:markers.map(m=>m.toArray()),radius}))
    const {airway}=pleura('anatomy-'+body)
    const surfaces=prepared.surfaces.filter(s=>s.key==='cartilage')
    const parts:ReferenceMesh[]=surfaces.map(({key,geometry})=>({
      name:key,positions:Float32Array.from(geometry.attributes.position.array),indices:Uint32Array.from(geometry.index!.array),
    }))
    for(const [name,data]of Object.entries(airway.walls)){
      const {positions,indices}=unpack(Buffer.from(data,'base64'))
      parts.push({name,positions,indices})
    }
    const {asset}=JSON.parse(raw.subarray(20,20+raw.readUInt32LE(12)).toString())
    const model=meshParts(asset,parts,{body,common:prepared.common,airways,oral:airway.path,clearance:clearance(body,prepared)})
    return encodeMesh(model.info,model.raw)
  } finally {
    prepared.release()
    for(const item of prepared.surfaces)item.geometry.dispose()
  }
}
