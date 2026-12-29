import { surfaceNormals } from '../normals.ts'
import {
  Box3, BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Mesh, Vector3,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Vitals } from '../../simulation/vitals.ts'
import { expansion } from './motion.ts'
import { chestPoint } from '../heart/motion.ts'
import { respiratoryDuct } from './bronchus.ts'
import { ventilation,volume } from './ventilation.ts'
import { bronchioles } from './branches.ts'
import type { Anatomy } from '../atlas/assets.ts'

export type Airway={name:string,side:string,path:CatmullRomCurve3,markers:Vector3[],radius:number[]}

function alveolus(a:Anatomy,code:'r'|'l',airways:Airway[],segments:Mesh[],wall:BufferGeometry) {
  const {branches:circulation,acini,fluid}=a.vessels!
  const bed=circulation.find(b=>b.from===code+'Lung')!
  const region=acini.get(bed.index)
  if(!region)throw Error('Missing respiratory unit on '+code)
  const {feeder,returnPath,tap}=region
  const {side,route,site,frame}=tap
  const walls=segments.filter(m=>m.name.startsWith('right')===(code==='r'))
  const lungs=new Box3()
  for(const m of walls) lungs.union(m.geometry.boundingBox!)
  const airway=airways[route]
  if(airway?.side!==side||!lungs.containsPoint(site))throw Error('Pulmonary registration mismatch on the '+side)
  const branches=bronchioles(airways,walls[0].geometry.userData.branches,side,route,tap.radiusRatio)
  const root=branches.find(b=>b.root===airway && b.parent<0)!
  const duct=respiratoryDuct(tap,wall,root.a,root.control)
  // The capillary indices belong to this exact vessel mesh even when the body changes resolution.
  return {side,volume:volume(walls[0].geometry),bed,region,bloodWall:fluid.geometry,feeder,returnPath,airway,distal:duct.distal,duct,site,frame,lungs,branches}
}

export function pulmonaryPart(key:string|null) {
  return key==='lung_l'||key==='lung_r'||key==='bronchi'||key==='trachea'||key==='diaphragm'
}

export async function decodeChest(data:ArrayBuffer,a:Anatomy) {
  const {scene}=await new GLTFLoader().parseAsync(data,'')
  const {body,common,oral:upper,clearance,airways:tracks}=scene.userData as {
    body:string,common:number,oral:number[][],clearance:number[][],airways:{name:string,side:string,markers:number[][],radius:number[]}[]
  }
  if(body!==a.vessels!.body||!tracks?.length)throw Error('Mismatched airway registration')
  const airways=tracks.map(({name,side,markers:raw,radius})=>{
    const markers=raw.map(v=>new Vector3().fromArray(v))
    const path=new CatmullRomCurve3(markers)
    path.arcLengthDivisions=512
    return {name,side,markers,path,radius}
  })
  const surfaces:{key:string,geometry:BufferGeometry}[]=[]
  for(const m of scene.children)if(m instanceof Mesh){
    for(const mat of [m.material].flat())mat.dispose()
    surfaceNormals(m.geometry)
    surfaces.push({key:m.name,geometry:m.geometry})
  }
  const segments=['left','right'].map(name=>{
    const key=name==='left'?'lung_l':'lung_r'
    const part=a.parts.get(key)!
    const geometry=part.geometry.clone()
    if(!geometry.userData.referenceBounds)throw Error('Missing fitted lung')
    surfaces.push({key,geometry})
    const lobe=new Mesh(geometry,part.material)
    lobe.name=name
    return lobe
  })
  const bronchus=surfaces.find(s=>s.key==='bronchi')!.geometry
  const lungs=(['r','l'] as const).map(k=>alveolus(a,k,airways,segments,bronchus))
  const diaphragm=a.parts.get('diaphragm')!
  const muscle=new BufferGeometry()
  const pos=diaphragm.geometry.attributes.position
  const positions=new Float32BufferAttribute(new Float32Array(pos.count*3),3)
  const p=new Vector3()
  for(let i=0;i<pos.count;i++) {
    p.fromBufferAttribute(pos,i).applyMatrix4(diaphragm.matrixWorld)
    positions.setXYZ(i,p.x,p.y,p.z)
  }
  muscle.setAttribute('position',positions)
  muscle.setIndex(diaphragm.geometry.index!.clone())
  surfaceNormals(muscle)
  surfaces.push({key:'diaphragm',geometry:muscle})
  const oral=new CatmullRomCurve3(upper.map(p=>new Vector3().fromArray(p)))
  const start=a.digestive?.swallow.getPointAt(0)
  if(!oral.points.at(-1)?.equals(airways[0].markers[0])||start&&oral.points[0].distanceTo(start)>1e-6)
    throw Error('Upper airway does not meet the pharynx or windpipe')
  const flow=ventilation(oral,airways,common,clearance,lungs)
  const sides=lungs.map((side,i)=>({...side,stream:flow.ducts[i]}))
  return {id:a.id,airways,common,oral,flow,sides,surfaces,dispose(){
    for(const s of surfaces)s.geometry.dispose()
    for(const {duct}of sides){duct.physical.dispose();duct.local.dispose()}
  }}
}
export type Chest=Awaited<ReturnType<typeof decodeChest>>

export function installChest(a:Anatomy,chest:Chest) {
  for(const {key,geometry} of chest.surfaces) {
    const mesh=a.parts.get(key)
    if(!mesh || key==='diaphragm' || mesh.geometry===geometry) continue
    geometry.computeBoundingBox()
    mesh.geometry.dispose()
    mesh.geometry=geometry
    mesh.matrix.identity()
    a.bounds.set(key,geometry.boundingBox!.clone())
    geometry.boundingBox!.getCenter(mesh.material.uniforms.center.value)
  }
  a.root.updateMatrixWorld(true)
}

export function pulmonaryFrame(site:Chest['sides'][number],heart:Vector3,state:Vitals) {
  const scale=expansion(state)
  return site.frame.clone().scale(new Vector3(scale,scale,scale))
    .setPosition(chestPoint(site.site,heart,state.lung.breath,new Vector3()))
}
