import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Box3,Vector3,type Mesh,type Triangle } from 'three'
import type { Anatomy } from '../../src/viewer/atlas/assets.ts'
import { separateCartilage } from '../../src/viewer/atlas/registration.ts'
import { bodyPart } from '../alignment/part.ts'
import { indexed,Manifold } from '../alignment/solid.ts'
import { surface,triangles,vertices } from '../alignment/surface.ts'
import { load } from '../vascular/source.ts'
import { refineContacts,weld } from '../walls/refine.ts'
import { facets,warp } from '../walls/restore.ts'
import { components,patchPairs,type Patch } from '../walls/regions.ts'
import { costalSource,type Fit } from './archive.ts'

const ids=[3239,3242,3245,3248,3251,3254,3255,3333,3335,3337,3339,3341,3343,3345]
const patch=(mesh:Mesh)=>weld(vertices(mesh),mesh.geometry.index!.array)
const pack=({points,faces}:Patch)=>({position:points.flatMap(p=>p.toArray().map(x=>Math.round(x*10000))),index:faces})

async function restore(directory:string,target:Mesh){
  const files=ids.map(id=>readFileSync(join(directory,'FJ'+id+'.obj')))
  if(createHash('sha256').update(Buffer.concat(files)).digest('hex')!==costalSource)throw Error('Unknown costal cartilage sources')
  const source=await load('anatomy-male')
  const scene=source.get('larynx')!.parent!
  separateCartilage(scene)
  const base=patch(scene.getObjectByName('costal_cartilage') as Mesh)
  const frame=patch(target)
  const anchors=patchPairs(base,frame).flatMap((i,j)=>{
    if(i<0)return []
    const ref=base.points[i]
    return [{ref,shift:frame.points[j].clone().sub(ref),d:0,w:0}]
  })
  if(anchors.length<.9*frame.points.length)throw Error('Insufficient costal landmarks')
  const transform=warp(anchors,14)
  const solids=files.map(bytes=>{
    const {points,faces}=bodyPart(bytes)
    const groups=components(points,faces).filter(f=>f.length>3)
    if(groups.length!==1)throw Error('Ambiguous costal part')
    const main=weld(points,groups[0])
    const coords=Float32Array.from(main.points.flatMap(p=>transform(p).toArray()))
    return indexed(coords,Uint32Array.from(main.faces))
  })
  const joined=Manifold.union(solids)
  const smooth=joined.simplify(.018)
  try{
    const {vertProperties,triVerts,numProp}=smooth.getMesh()
    const points:Vector3[]=[]
    for(let i=0;i<vertProperties.length;i+=numProp)points.push(new Vector3().fromArray(vertProperties,i))
    return {points,faces:Array.from(triVerts)}
  }finally{
    for(const m of [...solids,joined,smooth])m.delete()
  }
}

// Project the local nerve envelope along the spine-to-sternum axis so both sides of the cartilage bend together.
function relieve(part:Patch,nerve:Triangle[],axis:Vector3){
  const wall=surface(facets(part))
  const nearby=new Box3().setFromPoints(part.points).expandByScalar(13)
  const local=nerve.filter(t=>nearby.intersectsTriangle(t))
  const contacts=local.filter(wall.intersects)
  if(!contacts.length)return
  const fibers=surface(local),gap=surface(contacts)
  const contact=surface(facets(part).filter(fibers.intersects))
  const q=new Vector3(),n=new Vector3()
  refineContacts(part,t=>contact.nearest(t.getMidpoint(new Vector3()),q,n,6)<6,1.7)
  const profile:{p:Vector3,height:number}[]=[]
  const source=surface(facets(part))
  for(const p of new Set(local.flatMap(t=>[t.a,t.b,t.c]))){
    if(gap.nearest(p,q,n,5)>=5)continue
    const origin=q.copy(p).addScaledVector(axis,-12)
    const height=13.8-source.distance(origin,axis,13.8)
    if(height>0)profile.push({p,height})
  }
  const controls:typeof profile=[]
  function shift(p:Vector3){
    let value=0
    for(const knot of controls){
      const z=q.subVectors(p,knot.p).dot(axis)
      const radial=q.lengthSq()-z*z
      value=Math.max(value,knot.height*Math.exp(-.5*radial/11**2))
    }
    return value
  }
  for(const {p,height}of profile.sort((a,b)=>b.height-a.height)){
    if(shift(p)<height+.05)controls.push({p,height:height+.18})
  }
  for(const p of part.points)p.addScaledVector(axis,shift(p))
}

// Each sternocostal piece follows the same rib and sternum across both atlas resolutions.
function attach(part:Patch,models:Anatomy[]){
  const p=part.points,q=new Vector3(),normal=new Vector3()
  const bones=models.flatMap(a=>[['ribs_l','ribs_r'],['sternum']].map(keys=>
    surface(keys.flatMap(k=>triangles(a.parts.get(k)!)))))
  for(const indices of components(p,part.faces)){
    const points=Array.from(new Set(indices),i=>p[i])
    const faces=facets({points:p,faces:indices})
    for(const bone of bones)for(let pass=0;pass<3;pass++){
      if(faces.some(bone.intersects))break
      let from:Vector3|undefined
      const delta=new Vector3()
      let gap=7
      for(const a of points){
        const d=bone.nearest(a,q,normal,gap)
        if(d>=gap)continue
        gap=d
        from=a.clone()
        delta.subVectors(q,from).addScaledVector(normal,-.38)
      }
      if(!from)throw Error('Costal attachment outside the rib cage')
      const width=Math.max(5,2*gap)
      for(const a of points)a.addScaledVector(delta,Math.exp(-.5*a.distanceToSquared(from)/(width*width)))
    }
    if(!bones.every(b=>faces.some(b.intersects)))throw Error('Unattached costal cartilage at '+points[0].toArray())
  }
}

export async function costalFrame(directory:string,high:Anatomy,low:Anatomy,nerve:Triangle[],blood:Triangle[],skin:Triangle[]):Promise<Fit['frame']>{
  const part=await restore(directory,high.parts.get('costal_cartilage')!)
  const center=(key:string)=>high.bounds.get(key)!.getCenter(new Vector3())
  relieve(part,nerve,center('sternum').sub(center('spine_thoracic')).normalize())
  attach(part,[high,low])
  const faces=facets(part)
  const collar=[high,low].flatMap(a=>['clavicle_l','clavicle_r'].flatMap(k=>triangles(a.parts.get(k)!)))
  for(const [label,barrier] of Object.entries({nerve,blood,skin,collar,fold:faces})){
    if(faces.some(surface(barrier).intersects))throw Error('Costal conflict at '+label)
  }
  console.log(high.id,'costal cartilage',faces.length,'faces')
  return {costal_cartilage:pack(part),larynx:pack(patch(high.parts.get('larynx')!))}
}
