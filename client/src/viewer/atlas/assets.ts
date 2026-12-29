import { yieldTask } from './prime.ts'
import { restore,retain,type AtlasFile } from './restore.ts'
import { surfaceNormals } from '../normals.ts'
import { Box3, Group, Mesh, Uint8BufferAttribute, type BufferGeometry, type ShaderMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import manifest from '../../../assets/atlas.json' with { type: 'json' }
import interiors from '../../../assets/interiors.json' with { type: 'json' }
import { config, loadPack } from '../../config.ts'
import { specimen,type Specimen } from '../micro/specimen.ts'
import { fitCapillary } from '../flow/cortex.ts'
import { batches } from '../batches.ts'
import { connect } from '../flow/routes.ts'
import { fitTract, type Tract } from '../gut/fit.ts'
import { gastricBed } from '../gut/arcade.ts'
import { abdominalWall } from '../arbor/attachment.ts'
import { epigastricBeds } from '../arbor/epigastric.ts'
import { unpack } from '../gut/format.ts'
import { bowelVolume, storage } from '../gut/storage.ts'
import { decode } from '../geometry.ts'
import { pigment, structures, type Scale } from './catalog.ts'
import { pelvicBounds } from '../pelvis/fit.ts'
import { nerveBounds } from '../neural/paths.ts'
import { attach } from '../muscle/joints.ts'
import { registerFrame, separateCartilage, separateCranial } from './registration.ts'
import { tissue } from './tissue.ts'

export type Part = Mesh<BufferGeometry, ShaderMaterial>
export type Anatomy = Awaited<ReturnType<typeof prepare>>
const packs: Record<string,AtlasFile> = {...manifest,...interiors}
const geometry=new WeakMap<Anatomy,Uint8Array[]>()
export async function packBuffer(id: string, signal?:AbortSignal, overview?:Anatomy) {
  signal?.throwIfAborted()
  const detail=Object.hasOwn(interiors,id)
  const pack=packs[id]
  const data = document.getElementById((detail?'interior-':'atlas-') + id)?.textContent
  const packed = data ? decode(data) : await loadPack(id, pack.sha256, (await config).assets, signal)
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))
  const buffer = await new Response(stream).arrayBuffer()
  signal?.throwIfAborted()
  return restore(buffer,pack,overview&&geometry.get(overview))
}

let shared:Promise<ReturnType<typeof unpack>> | undefined
type Digestion=Tract & {storage:ReturnType<typeof storage>,capacity:ReturnType<typeof bowelVolume>}
type PrepareOptions={digestive?:Digestion,cortex?:Specimen,incremental?:boolean,signal?:AbortSignal}

export async function loadAtlas(id:string,overview?:Anatomy,signal?:AbortSignal) {
  if(overview&&overview.id!==id.replace('anatomy-','overview-'))throw Error('Mismatched atlas reference')
  const body=id.startsWith('anatomy-') || id.startsWith('overview-')
  if(body) shared??=packBuffer('tract').then(unpack).catch(error=>{
    shared=undefined
    throw error
  })
  const [data,scaffold,cortex]=await Promise.all([packBuffer(id,signal,overview),body ? shared : undefined,
    id==='cortical'?specimen(packBuffer('neuropil'),key=>document.getElementById('mesh-'+key)?.textContent??undefined,packBuffer('cortex')):undefined])
  try {
    const reuse=id.startsWith('overview-')?packs[id.replace('overview-','anatomy-')].shared:undefined
    const ranges=reuse&&retain(data,reuse)
    const model=await prepare(data,id,scaffold,{digestive:overview?.digestive,cortex,incremental:true,signal})
    if(ranges)geometry.set(model,ranges)
    if(overview)geometry.delete(overview)
    return model
  } catch (error) {
    cortex?.dispose()
    throw error
  }
}

export async function prepare(buffer: ArrayBuffer, id: string, scaffold?:ReturnType<typeof unpack>,options:PrepareOptions={}) {
  const scale: Scale = id === 'brain' || id === 'cortical' ? id : 'body'
  const body=id.endsWith('female') ? 'female' : 'male'
  const expected = structures(body, scale)
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const { scene } = await loader.parseAsync(buffer, '')
  const root = new Group()
  const parts = new Map<string, Part>()
  const bounds = new Map<string, Box3>()
  scene.updateMatrixWorld(true)
  if(scale==='body'){
    separateCranial(scene)
    separateCartilage(scene)
  }
  const trees=new Map<number,BufferGeometry>()
  const meshes:Mesh[]=[]
  scene.traverse(object=>{if(object instanceof Mesh)meshes.push(object)})
  let next=performance.now()+6
  for(const object of meshes) {
    if(options.incremental&&performance.now()>=next){
      await yieldTask()
      options.signal?.throwIfAborted()
      next=performance.now()+6
    }
    const key = object.name === 'skin_1' ? 'skin' : object.name
    const geometry: BufferGeometry = object.geometry
    if(object.userData.pial){
      const {pial}=object.userData
      geometry.userData.pial=pial
      trees.set(pial.side,geometry)
      for(const m of [object.material].flat())m.dispose()
      continue
    }
    if(object.userData.glomerulus)geometry.userData.glomerulus=object.userData.glomerulus
    if(object.userData.arbor)geometry.userData.arbor=object.userData.arbor
    if(object.userData.anchors)geometry.userData.anchors=object.userData.anchors
    if(object.userData.regions){
      const regions=object.userData.regions
      geometry.userData.regions=regions
      const supply=new Uint8Array(geometry.attributes.position.count)
      for(const {first,count,vein}of regions)if(vein===(key==='pulmonary_vessels'))supply.fill(1,first,first+count)
      geometry.setAttribute('supply',new Uint8BufferAttribute(supply,1))
    }
    if(object.userData.duct){
      const first=object.userData.duct
      const mask=new Uint8Array(geometry.attributes.position.count)
      if(!Number.isInteger(first)||first<1||first>=mask.length)throw Error('Invalid duct boundary for '+key)
      mask.fill(1,first)
      geometry.userData.duct=first
      geometry.setAttribute('duct',new Uint8BufferAttribute(mask,1))
    }
    if(object.userData.referenceBounds){
      geometry.userData.referenceBounds=object.userData.referenceBounds
      geometry.userData.branches=object.userData.branches
      geometry.userData.perfusion=object.userData.perfusion
    }
    if(scale==='body') {
      registerFrame(body,key,geometry,object.matrixWorld)
      if(options.incremental)batches(geometry)
    }
    if (!geometry.hasAttribute('normal')) surfaceNormals(geometry)
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    const box = geometry.boundingBox!.clone().applyMatrix4(object.matrixWorld)
    const lower=scale==='body'&&attach(body,geometry,key,object.matrixWorld)
    const mesh = new Mesh(geometry, tissue(pigment(key, scale), box.getCenter(new Vector3()),false,lower,geometry.hasAttribute('supply'),geometry.hasAttribute('duct')))
    if(lower)mesh.frustumCulled=false
    mesh.name = key
    mesh.matrixAutoUpdate = false
    mesh.matrix.copy(object.matrixWorld)
    root.add(mesh)
    bounds.set(key, box)
    parts.set(key, mesh)
    for (const m of [object.material].flat()) m.dispose()
  }
  if(trees.size)parts.get('cortex')!.geometry.userData.trees=trees
  if (parts.size !== expected.length || expected.some(p => !parts.has(p.key))) throw Error('Unexpected atlas contents for ' + id)
  root.updateMatrixWorld(true)
  if(options.incremental)await yieldTask()
  options.signal?.throwIfAborted()
  const vessels = scale === 'body' ? connect(id, parts, bounds) : undefined
  if(vessels){
    nerveBounds(body,bounds)
    bounds.set('pelvic',pelvicBounds(bounds))
    bounds.set('urinary',new Box3().union(bounds.get('kidney_r')!).union(bounds.get('kidney_l')!).union(bounds.get('urethra')!))
    attach(body,vessels.fluid.geometry,'vessels')
    vessels.fluid.frustumCulled=false
    if(options.incremental){
      batches(vessels.fluid.geometry)
      for(const m of vessels.arbor?.flows??[])batches(m.geometry)
    }
    for(const graft of vessels.repairs)if(attach(body,graft.geometry,graft.name,graft.matrixWorld))graft.frustumCulled=false
  }
  const {cortex}=options
  if(cortex)bounds.set('synapse',cortex.box)
  const capillary=scale==='cortical'?fitCapillary(parts.get('capillaries')!,cortex?.routes):undefined
  const outlet=vessels?.branches.find(b=>b.from==='gut')?.stations[0]
  const prior=options.digestive
  if(prior&&(!outlet||prior.body!==body||!prior.villus.returnSite.p.equals(outlet.p)||prior.villus.returnSite.radius!==outlet.radius))
    throw Error('Mismatched digestive outlet')
  let digestive=prior
  if(!prior&&outlet&&scaffold){
    if(options.incremental)await yieldTask()
    options.signal?.throwIfAborted()
    const tract=fitTract(body,scaffold,outlet)
    digestive={...tract,storage:storage(tract),capacity:bowelVolume(tract)}
  }
  if(vessels?.arbor){
    const wall=parts.get('arteries_abdomen')!
    const layer=abdominalWall(parts.get('abdominal_muscles')!)
    if(digestive)vessels.arbor.register(gastricBed(digestive,vessels,layer,wall),wall)
    for(const bed of epigastricBeds(vessels,layer,wall))vessels.arbor.register(bed,wall)
  }
  if(digestive) for(const {name,geometry} of digestive.surfaces) {
    const part=parts.get(name)!
    part.geometry.dispose()
    part.geometry=geometry
    part.matrix.identity()
    bounds.set(name,geometry.boundingBox!.clone())
    geometry.boundingBox!.getCenter(part.material.uniforms.center.value)
  }
  root.updateMatrixWorld(true)
  const box = new Box3().setFromObject(root)
  const dispose = () => {
    vessels?.dispose()
    cortex?.dispose()
    for(const tree of trees.values())tree.dispose()
    for (const part of parts.values()) {
      if(!prior?.surfaces.some(s=>s.geometry===part.geometry))part.geometry.dispose()
      part.material.dispose()
    }
  }
  return { id, root, scale, parts, bounds, box, vessels, digestive, capillary, cortex, dispose }
}
