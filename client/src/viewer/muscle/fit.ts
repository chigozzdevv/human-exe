import { surfaceNormals } from '../normals.ts'
import {
  Box3, BufferGeometry, DoubleSide, Float32BufferAttribute,
  Mesh, MeshBasicMaterial, Raycaster, Vector3,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Anatomy, Part } from '../atlas/assets.ts'
import { traffic } from './transit.ts'
import { ease } from '../atlas/journey.ts'

type Location='forearm'|'thigh'
const center=(b:Box3)=>b.getCenter(new Vector3())

function lift(mesh:Part) {
  const geometry=new BufferGeometry()
  const pos=mesh.geometry.attributes.position
  const out=new Float32BufferAttribute(new Float32Array(pos.count*3),3)
  const p=new Vector3()
  for(let i=0;i<pos.count;i++) {
    p.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld)
    out.setXYZ(i,p.x,p.y,p.z)
  }
  geometry.setAttribute('position',out)
  geometry.setIndex(mesh.geometry.index!.clone())
  surfaceNormals(geometry)
  geometry.computeBoundingBox()
  return geometry
}

function seat(a:Anatomy,side:string,to:Vector3,name:string,g:BufferGeometry){
  if(name==='rectus_femoris')return
  const ligament=name==='patellar_ligament'
  const female=a.vessels!.body==='female',sign=side==='l'?1:-1
  const patella=a.parts.get('patella_'+side)!,shin=a.parts.get('lower_leg_'+side)!
  const ray=new Raycaster(new Vector3(),new Vector3(0,0,-1))
  const attr=g.attributes.position
  g.computeBoundingBox()
  const {min,max}=g.boundingBox!
  const p=new Vector3()
  for(let i=0;i<attr.count;i++) {
    p.fromBufferAttribute(attr,i)
    const u=(max.y-p.y)/(max.y-min.y)
    if(ligament){
      p.z-=(female?.005:.0045)-u*(female?.029:.0265)
      p.z*=female?.74:.89
      p.z+=to.z*(female?.26:.11)+.0055-(female?.006:.0029)*u
      p.x-=sign*(female?.006:.004)*u
      p.y=to.y-.011-(female?.036:.043)*u
    }
    ray.ray.origin.set(p.x,p.y,.15)
    const hit=ray.intersectObjects([patella,shin],false)[0]
    if(hit){
      const z=hit.point.z
      if(ligament&&u>.79) p.z+=(z+.0002-p.z)*ease(u,.79,1)
      p.z=Math.max(z+.00004,p.z)
    }
    attr.setXYZ(i,p.x,p.y,p.z)
  }
}

function register(a:Anatomy,parts:Map<string,BufferGeometry>,side:string) {
  const target=(key:string)=>a.bounds.get(key+'_'+side)!
  const source=(key:string)=>parts.get(key+'_'+side.toUpperCase())!.boundingBox!
  const upper=source('femur'),leg=target('femur')
  const patella=source('patella')
  const knee=center(patella),to=center(target('patella'))
  const s=leg.max.y-to.y
  const factor=s/(upper.max.y-knee.y)
  const p=new Vector3()
  const hip=center(leg).sub(to).sub(center(upper).sub(knee).multiplyScalar(.71))
  const partsForSide=['rectus_femoris','tendon_of_quadriceps_femoris','patellar_ligament'].map(name=>{
    const g=parts.get(name+'_'+side.toUpperCase())!
    const array=g.attributes.position
    for(let i=0;i<array.count;i++) {
      p.fromBufferAttribute(array,i).sub(knee)
      const ratio=ease(p.y*factor/s,0,.92)
      p.x=.73*p.x+ratio*hip.x
      p.z=.74*p.z+ratio*hip.z*.39
      p.y*=factor
      p.add(to)
      array.setXYZ(i,p.x,p.y,p.z)
    }
    seat(a,side,to,name,g)
    g.computeBoundingBox()
    g.computeBoundingSphere()
    surfaceNormals(g)
    return g
  })
  return partsForSide
}

function fascicle(g:BufferGeometry,site:Vector3) {
  const probe=new Mesh(g,new MeshBasicMaterial({side:DoubleSide}))
  const ray=new Raycaster(site.clone().add(new Vector3(0,0,.2)),new Vector3(0,0,-1))
  const hits=ray.intersectObject(probe)
  probe.material.dispose()
  for(let i=1;i<hits.length;i+=2) {
    const front=hits[i-1].point.z,back=hits[i].point.z
    if(front>site.z+.002 && back<site.z-.002) return {site,depth:front-back}
  }
  throw Error('Muscle sample lies outside the registered tissue')
}

function secondary(model:Anatomy,side:'l'|'r',parts:Map<string,BufferGeometry>){
  const items:{geometry:BufferGeometry,key:string,material:'muscle'|'bone'|'meniscus'|'cartilage'|'ligament'}[]=[]
  for(const base of ['quadriceps','hamstrings','adductors','shin_muscles','calf','femur','lower_leg','patella']){
    const key=base+'_'+side
    const geometry=lift(model.parts.get(key)!)
    parts.set(key,geometry)
    const hard=base==='femur'||base==='lower_leg'||base==='patella'
    items.push({geometry,key,material:hard?'bone':'muscle'})
  }
  for(const name of ['anterior_cruciate_ligament_of_knee','posterior_cruciate_ligament_of_knee','tibial_collateral_ligament',
    'fibular_collateral_ligament','meniscus','articular_cartilage_of_knee']){
    const geometry=parts.get(name+'_'+side.toUpperCase())!
    if(!geometry)throw Error('Missing knee detail '+name+' '+side)
    surfaceNormals(geometry)
    const material=name==='meniscus'?'meniscus':name.includes('cartilage')?'cartilage':'ligament'
    items.push({geometry,key:name,material})
  }
  return items
}

function connection(model:Anatomy,region:Location,side:'l'|'r',walls:BufferGeometry[],details:ReturnType<typeof secondary>=[]) {
  const tissue=model.vessels!.muscles.find(s=>s.side===side&&s.region===region)
  if(!tissue)throw Error('Missing blood supply for '+region+' '+side)
  const {depth}=fascicle(walls[0],tissue.site)
  const fluid=model.vessels!.fluid.geometry
  const vessels=tissue.tubes.map(({start,end})=>{
    const shell=new BufferGeometry()
    const order=new Map<number,number>(),position:number[]=[],index:number[]=[]
    const v=new Vector3()
    for(let j=start;j<end;j++){
      const id=fluid.index!.getX(j)
      if(!order.has(id)){
        order.set(id,position.length/3)
        v.fromBufferAttribute(fluid.attributes.position,id).toArray(position,position.length)
      }
      index.push(order.get(id)!)
    }
    shell.setAttribute('position',new Float32BufferAttribute(position,3))
    shell.setIndex(index)
    surfaceNormals(shell)
    return shell
  })
  return {...tissue,vessels,transit:traffic(tissue),depth,key:(tissue.arm?'forearm_muscles_':'quadriceps_')+side,bounds:walls[0].boundingBox!,walls,details}
}

export async function decodeMuscle(buffer:ArrayBuffer,a:Anatomy) {
  const {scene}=await new GLTFLoader().parseAsync(buffer,'')
  const parts=new Map<string,BufferGeometry>()
  for(const m of scene.children) if(m instanceof Mesh) {
    for(const material of [m.material].flat()) material.dispose()
    m.geometry.computeBoundingBox()
    parts.set(m.name,m.geometry)
  }
  if(parts.size!==22) throw Error('Incomplete muscle reference')
  const arms:Unit[]=[],legs:Unit[]=[]
  for(const side of ['l','r'] as const) {
    const thigh=register(a,parts,side)
    legs.push(connection(a,'thigh',side,thigh,secondary(a,side,parts)))
    const forearm=lift(a.parts.get('forearm_muscles_'+side)!)
    parts.set('forearm_'+side,forearm)
    arms.push(connection(a,'forearm',side,[forearm]))
  }
  return {id:a.id,arms,legs,all:[...legs,...arms],dispose(){
    for(const g of parts.values())g.dispose()
    for(const unit of [...legs,...arms])for(const g of unit.vessels)g.dispose()
  }}
}

export type Muscle=Awaited<ReturnType<typeof decodeMuscle>>
export type Unit=ReturnType<typeof connection>
