import { surfaceNormals } from '../normals.ts'
import { Box3, CatmullRomCurve3, Mesh, Vector3,type BufferGeometry } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import settings from '../../../../data/parameters/lymph.json' with {type:'json'}
import type { Anatomy } from '../atlas/assets.ts'
import { registerVillus } from '../gut/villus.ts'

const point=(v:number[])=>new Vector3().fromArray(v).multiplyScalar(.001)

export async function decodeNode(buffer:ArrayBuffer,a:Anatomy) {
  const {scene}=await new GLTFLoader().parseAsync(buffer,'')
  const layers=new Map<string,BufferGeometry>()
  for(const mesh of scene.children)if(mesh instanceof Mesh) {
    for(const m of [mesh.material].flat())m.dispose()
    layers.set(mesh.name,mesh.geometry)
  }
  const dispose=()=>layers.forEach(g=>g.dispose())
  try {
    if(!a.vessels||!a.digestive)throw Error('Missing abdominal landmarks')
    const cfg=settings[a.digestive.body]
    const site=point(cfg.site)
    const bounds=layers.get('capsule_of_lymph_node')!.boundingBox!
    const delta=site.clone().sub(bounds.getCenter(new Vector3()))
    for(const g of layers.values()){
      g.translate(delta.x,delta.y,delta.z)
      surfaceNormals(g)
    }
    const at=(name:string,i:number)=>{
      const attr=layers.get(name)!.getAttribute('position')
      if(i>=attr.count)throw Error('Missing lymphatic terminal')
      return new Vector3().fromBufferAttribute(attr,i)
    }
    const inlet=at('afferent_lymphatic_vessel',cfg.inlet)
    const outlet=at('efferent_lymph_node',cfg.outlet)
    if(inlet.y>=site.y||outlet.y<=site.y||!new Box3().setFromCenterAndSize(site,new Vector3(.026,.016,.018)).containsPoint(inlet))
      throw Error('Misaligned lymph node')
    const tap=registerVillus(a.digestive,a.vessels)
    const origin=tap.lacteal.getPoint(0).applyMatrix4(tap.world)
    const feeder=tap.collector
    if(feeder.getPoint(1).distanceTo(inlet)>1e-7)throw Error('Lymphatic channel misses its node')
    const plexus=[-1,0,1].map(side=>new CatmullRomCurve3([inlet,
      inlet.clone().lerp(site,.62).add(new Vector3(.0022*side,0,.0006)),
      site.clone().add(new Vector3(.0052*side,.0002,-.0008)),
      outlet.clone().lerp(site,.53).add(new Vector3(.003*side,0,.00021)),outlet]))
    const vein=a.vessels.branches.find(b=>b.from==='lConfluence'&&b.to==='svc')!
    const end=new Vector3()
    vein.sample(0,end)
    const [pool,...trunk]=cfg.course.map(point)
    const discharge=new CatmullRomCurve3([outlet,...cfg.collector.map(point),pool])
    const duct=new CatmullRomCurve3([pool,...trunk,end])
    duct.arcLengthDivisions=652
    return {layers,site,origin,inlet,outlet,feeder,discharge,duct,plexus,end,vein,tap,dispose}
  } catch(error) {dispose();throw error}
}

export type Node=Awaited<ReturnType<typeof decodeNode>>
