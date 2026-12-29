import { surfaceNormals } from '../normals.ts'
import { Box3, CatmullRomCurve3, Matrix4, Mesh, Ray, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { VascularModel } from '../flow/routes.ts'
import type { Body } from '#player'
import { boundaries } from '../flow/collar.ts'
import { pelvicFrame } from '../pelvis/fit.ts'
import { scatter } from '../flow/particles.ts'
import { rim } from './rim.ts'
import { ureter } from './ureter.ts'
import { cortex } from './site.ts'

function transverse(mesh:Mesh) {
  const pos=mesh.geometry.attributes.position
  const points=Array.from({length:pos.count},(_,i)=>new Vector3().fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld))
  return {bounds:new Box3().setFromPoints(points),points}
}
const center=(box:Box3)=>box.getCenter(new Vector3())
const size=(box:Box3)=>box.getSize(new Vector3())
const bounds=(part:Mesh)=>new Box3().setFromObject(part,true)
function register(from:Box3,to:Box3) {
  const scale=size(to).divide(size(from))
  return new Matrix4().makeScale(scale.x,scale.y,scale.z).setPosition(center(to).sub(center(from).multiply(scale)))
}

export function chamberOrigin(mesh:Mesh,body:Body) {
  const origin=center(bounds(mesh))
  if(body==='female')origin.y+=.0041
  return origin
}

function cavity(map:Map<string,Mesh>,reservoir:Vector3) {
  const cells=new Map<number,{box:Box3,vertices:Vector3[]}>()
  for(const [name,part] of map) {
    if(!name.startsWith('fundus_of_urinary_bladder'))continue
    const {points,bounds}=transverse(part)
    const faces=part.geometry.index!.array
    const factor=size(bounds).multiplyScalar(3/13)
    const q=new Vector3()
    for(let i=0;i<faces.length;i+=3) {
      const a=points[faces[i]],b=points[faces[i+1]],c=points[faces[i+2]]
      q.copy(a).add(b).add(c).addScaledVector(bounds.min,-3).divide(factor).floor()
      const id=q.x+16*(q.y+16*q.z)
      let cell=cells.get(id)
      if(!cell)cells.set(id,cell={box:new Box3(),vertices:[]})
      cell.box.expandByPoint(a).expandByPoint(b).expandByPoint(c)
      cell.vertices.push(a,b,c)
    }
  }
  const ray=new Ray(reservoir),point=new Vector3(),positions:Vector3[]=[]
  for(let i=0;i<155;i++) {
    ray.direction.setFromSphericalCoords(1,Math.acos(2*scatter(i*3)-1),Math.PI*2*scatter(i*3+1))
    let distance=Infinity
    for(const {box,vertices:v} of cells.values()) {
      if(!ray.intersectsBox(box))continue
      for(let j=0;j<v.length;j+=3) if(ray.intersectTriangle(v[j],v[j+1],v[j+2],false,point))
        distance=Math.min(distance,reservoir.distanceTo(point))
    }
    if(Number.isFinite(distance)) positions.push(ray.direction.clone().multiplyScalar(.81*distance*Math.cbrt(scatter(i*3+2))))
  }
  return positions
}

export async function urinaryAtlas(buffer:ArrayBuffer,parts:Map<string,Mesh>,body:Body,pause?:()=>Promise<void>) {
  const {scene}=await new GLTFLoader().parseAsync(buffer,'')
  const map=new Map<string,Mesh>()
  const filter=new Map<string,Mesh>()
  for(const m of scene.children) if(m instanceof Mesh) {
    for(const material of [m.material].flat()) material.dispose()
    if(m.name.startsWith('corpuscle_'))filter.set(m.name.slice(10),m)
    else map.set(m.name,m)
  }
  if(filter.size!==5)throw Error('Incomplete renal corpuscle')
  const gate=(name:string)=>boundaries(filter.get(name)!.geometry)[0]
  const openings={inlet:gate('inlet'),outlet:gate('outlet'),tubule:gate('tubule')}
  for(const m of filter.values())surfaceNormals(m.geometry)
  const fit=pelvicFrame(body)
  const reservoir=chamberOrigin(parts.get('bladder')!,body)
  for(const [name,m] of map) if(name.includes('urinary_bladder')||name.startsWith('ureteral_orifice')) m.geometry.applyMatrix4(fit)
  function fitSide(side:'r'|'l',k:number){
    const code=side.toUpperCase()
    const kidney=bounds(parts.get('kidney_'+side)!)
    const organ=center(kidney)
    const capsule=map.get('kidney_capsule_'+code)!
    const align=register(bounds(capsule),kidney)
    const region=Array.from(map).filter(([n])=>n.includes('_'+code) && !n.startsWith('ureter'))
    for(const [,m] of region) m.geometry.applyMatrix4(align)
    const tuft=cortex(body,side)
    const closest=(prefix:string,q:Vector3)=>region.filter(([n])=>n.startsWith(prefix)).map(([,m])=>center(bounds(m)))
      .sort((a,b)=>a.distanceToSquared(q)-b.distanceToSquared(q))[0]
    const papilla=closest('renal_papilla',tuft)
    const minor=closest('minor_calyx',papilla)
    const major=closest('major_calyx',minor)
    const funnel=map.get('renal_pelvis_'+code)!
    if(code==='R'&&body==='female'){
      const position=funnel.geometry.attributes.position
      const axis=new Vector3(-.033,1.0448,-.0108),q=new Vector3()
      for(let i=0;i<position.count;i++){
        q.fromBufferAttribute(position,i)
        const f=Math.max(0,Math.min(1,(.007-q.distanceTo(axis))/.005))
        q.x-=.00082*f
        q.z+=.00125*f
        position.setXYZ(i,q.x,q.y,q.z)
      }
      funnel.geometry.computeBoundingBox()
    }
    const hilum=center(bounds(funnel))
    const tube=map.get('ureter_'+code)!
    const {course,wall,drain}=ureter(body,side)
    const orifice=map.get('ureteral_orifice_'+code)!
    const opening=rim(orifice,center(bounds(orifice)).multiplyScalar(1000)).center.multiplyScalar(.001)
    tube.geometry.dispose()
    tube.geometry=wall
    const canal=drain(reservoir)
    const pelvis=new CatmullRomCurve3([papilla,minor,major,hilum,course[0]])
    return {side,k,code,papilla,organ,opening,openings,canal,pelvis,course}
  }
  await pause?.()
  const right=fitSide('r',0)
  await pause?.()
  const sides=[right,fitSide('l',1)]
  await pause?.()
  for(const m of map.values()) surfaceNormals(m.geometry)
  const outlet=parts.get('urethra')!
  const urethra=outlet.geometry.clone().applyMatrix4(outlet.matrixWorld)
  const dispose=()=>{
    urethra.dispose()
    for(const m of map.values())m.geometry.dispose()
    for(const m of filter.values())m.geometry.dispose()
  }
  await pause?.()
  return {sides,filter,reservoir,fluid:cavity(map,reservoir),map,urethra,dispose}
}
export async function decodeRenal(buffer:ArrayBuffer,parts:Map<string,Mesh>,vessels:VascularModel,pause?:()=>Promise<void>) {
  const atlas=await urinaryAtlas(buffer,parts,vessels.body,pause)
  try {
    const sides=atlas.sides.map(side=>{
      const connected=vessels.kidneys.find(k=>k.side===side.side)
      if(!connected)throw Error('Missing renal circulation')
      if(connected.unit.papilla.distanceTo(side.papilla)>1e-8)throw Error('Renal papilla and calyx are misaligned')
      return {...side,...connected.unit,connected,bed:connected.bed}
    })
    return {...atlas,sides}
  }catch(error){
    atlas.dispose()
    throw error
  }
}

export type Renal=Awaited<ReturnType<typeof decodeRenal>>
