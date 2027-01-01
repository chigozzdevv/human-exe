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
import { field } from './fit.ts'
import type { surface } from './surface.ts'
import type { ReferenceMesh } from '../reference.ts'
import { encodeMesh,meshParts } from '../glb.ts'

type Route={name:string,points:[number,number,number,number][]}
const center=(b:Box3)=>b.getCenter(new Vector3())
const size=(b:Box3)=>b.getSize(new Vector3())

type Reference={id:string,bounds:Map<string,Box3>}
function registration(a:Reference,from:Box3,paths:Route[],routes:Route[]) {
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
  function airway(p:Vector3) {
    const u=Math.max(0,Math.min(1,(p.y-fork.y)/(start.y-fork.y)))
    v.lerpVectors(fork,start,u)
    const taper=1-ease(p.distanceTo(v),.014,.058)
    offset.lerpVectors(lower,top,u).sub(v.multiply(scale).add(shift))
    p.multiply(scale).add(shift).addScaledVector(offset,taper)
    return withinRibs(mediastinum(p,Math.sign(p.x),1-taper),female,true)
  }
  function anterior(p:Vector3){
    const band=ease(p.y,1.17,1.21)*(1-ease(p.y,1.242,1.292))
    return band*(1-ease(p.x,.049,.084))
  }
  function landmark(seed:Vector3,side:number) {
    if(!female)return withinRibs(mediastinum(seed,side),female,false)
    const rest=seed.clone()
    withinRibs(mediastinum(seed,side),female,false)
    seed.lerp(rest,.58*ease(seed.y,floor+.022,floor+.076))
    seed.lerp(rest,ease(seed.y,floor+.051,floor+.093))
    if(side>0){
      seed.z-=.3*anterior(seed)*Math.max(0,seed.z-.002)
    }
    return seed
  }

  const span=Math.sqrt(scale.x*scale.z)
  const shape=new Vector3(span,scale.y,span)
  const origin=center(to).sub(center(from).multiply(shape))
  const heart=a.bounds.get('heart')!
  const mid=center(heart),radii=size(heart).multiplyScalar(.5)
  const anchors=routes.map(({points})=>{
    const p=new Vector3().fromArray(points.at(-1)!)
    const at=p.clone().multiply(shape).add(origin)
    p.multiply(scale).add(shift)
    const side=p.x<0?-1:1
    return {side,at,delta:landmark(p,side).sub(at)}
  })
  function lung(side:number){
    const outlets=anchors.filter(a=>a.side===side)
    const delta=new Vector3()
    return (p:Vector3)=>{
      p.multiply(shape).add(origin)
      delta.setScalar(0)
      let total=1
      for(const a of outlets){
        const weight=(.03**2/(p.distanceToSquared(a.at)+.01**2))**2
        delta.addScaledVector(a.delta,weight)
        total+=weight
      }
      p.addScaledVector(delta,1/total)
      const distance=v.subVectors(p,mid).divide(radii).length()
      const space=.004*(1-ease(distance,.6,1.55))
      p.x+=side*space
      p.z-=space
      if(female&&side>0)p.y-=.005*anterior(p)*ease(p.z,-.015,.012)
      return p
    }
  }
  return {airway,left:lung(1),right:lung(-1),common}
}

type Wall=ReturnType<typeof surface>
function seat(segments:Mesh[],tips:Vector3[],wall:Wall){
  const shift=field(24),p=new Vector3(),dir=new Vector3(),hit=new Vector3(),point=new Vector3(),normal=new Vector3()
  const positions=segments.map(m=>m.geometry.attributes.position)
  const closest=(p:Vector3)=>tips.reduce((a,b)=>p.distanceToSquared(a)<p.distanceToSquared(b)?a:b)
  for(const pos of positions)for(let i=0;i<pos.count;i++){
    p.fromBufferAttribute(pos,i).multiplyScalar(1000)
    const start=closest(p)
    const length=dir.subVectors(p,start).length()
    if(length<8)continue
    dir.divideScalar(length)
    const reach=length+1.5
    const d=wall.distance(start,dir,reach)
    if(d>=reach)continue
    hit.copy(start).addScaledVector(dir,d)
    if(wall.nearest(hit,point,normal,.1)>=.1)continue
    if(normal.dot(dir)>0)normal.negate()
    shift.move(p,normal.multiplyScalar(Math.min(4,reach-d)))
  }
  for(const pos of positions)for(let i=0;i<pos.count;i++){
    p.fromBufferAttribute(pos,i).multiplyScalar(1000)
    const weight=ease(p.distanceTo(closest(p)),8,28)
    point.copy(p)
    shift.apply(point)
    p.lerp(point,weight).multiplyScalar(.001)
    pos.setXYZ(i,p.x,p.y,p.z)
  }
}

export async function registerChest(data:ArrayBuffer,a:Reference,wall?:Wall) {
  const {scene}=await new GLTFLoader().parseAsync(data,'')
  const paths=scene.userData.paths as Route[]
  const extensions=scene.userData.extensions as Route[]
  const meshes=scene.children.filter((o):o is Mesh=>o instanceof Mesh)
  const segments=meshes.filter(m=>m.name.includes('bronchopulmonary'))
  if(segments.length!==20 || paths.length!==20) throw Error('Incomplete lung reference')
  const box=new Box3()
  for(const m of segments) box.union(m.geometry.boundingBox!)
  const probe=new MeshBasicMaterial({side:DoubleSide})
  const routes=[...paths,...extensions]
  const {airway,left,right,common}=registration(a,box,paths,routes)
  const airways=routes.map(({name,points})=>{
    const markers=points.map(raw=>airway(new Vector3().fromArray(raw)))
    const path=new CatmullRomCurve3(markers)
    path.arcLengthDivisions=512
    const side=markers.at(-1)!.x<0?'right':'left'
    if(name!=='bronchus'&&!name.startsWith(side)) throw Error('Incorrect lung side for '+name)
    return {name,side,path,markers,radius:points.map(v=>v[3])}
  })
  for(const m of meshes) {
    for(const mat of [m.material].flat())if(mat!==probe)mat.dispose()
    m.material=probe
    const fit=segments.includes(m)?m.name.startsWith('right')?right:left:airway
    const p=new Vector3(),pos=m.geometry.attributes.position
    for(let i=0;i<pos.count;i++) {
      fit(p.fromBufferAttribute(pos,i))
      pos.setXYZ(i,p.x,p.y,p.z)
    }
  }
  if(wall)for(const side of ['left','right']){
    const tissue=segments.filter(m=>m.name.startsWith('right')===(side==='right'))
    const tips=airways.filter(a=>a.side===side).map(a=>a.markers.at(-1)!.clone().multiplyScalar(1000))
    seat(tissue,tips,wall)
  }
  const groups=new Map<string,BufferGeometry[]>()
  for(const m of meshes){
    const lobe=segments.includes(m)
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
