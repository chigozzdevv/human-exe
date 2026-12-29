import { surfaceNormals } from '../normals.ts'
import { Box3, BufferGeometry, Group, Mesh, Vector3, type Material } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

export const cavity = { Right_atrium:0, Right_ventricle:1, Left_atrium:4, Left_ventricle:5 } as const
export type Chamber = typeof cavity[keyof typeof cavity]
export type Patch = { index:Chamber, region:number, geometry:BufferGeometry }
export type Rim = { index:Chamber, region:number, points:Vector3[], center:Vector3, normal:Vector3, radius:number }
export type Heart = Awaited<ReturnType<typeof decodeHeart>>

const address=({x,y,z}:Vector3)=>Math.round(x*1e8)+'/'+Math.round(y*1e8)+'/'+Math.round(z*1e8)

function boundary(geometry:BufferGeometry) {
  const triangles=geometry.index!, pos=geometry.attributes.position
  const edges=new Map<number,number[]>()
  const welded=new Map<string,number>(), point=new Vector3()
  const ids=Array.from({length:pos.count},(_,i)=>{
    const key=address(point.fromBufferAttribute(pos,i))
    if (!welded.has(key)) welded.set(key,i)
    return welded.get(key)!
  })
  for (let i=0;i<triangles.count;i+=3) {
    for (let j=0;j<3;j++) {
      const a=ids[triangles.getX(i+j)], b=ids[triangles.getX(i+(j+1)%3)]
      const back=edges.get(b)
      if (back?.includes(a)) {back.splice(back.indexOf(a),1);continue}
      if (!edges.has(a)) edges.set(a,[])
      edges.get(a)!.push(b)
    }
  }
  const loops:Vector3[][]=[]
  for (const [start,out] of edges) while (out.length) {
    const path:number[]=[]
    let current=start
    for (;;) {
      const seen=path.indexOf(current)
      if (seen>=0) {
        const ring=path.splice(seen)
        if (ring.length<3) throw Error('Degenerate cardiac rim')
        loops.push(ring.map(i=>new Vector3().fromBufferAttribute(pos,i)))
        if (!path.length) break
      }
      path.push(current)
      const next=edges.get(current)?.pop()
      if (next==null) throw Error('Unclosed cardiac rim')
      current=next
    }
  }
  return loops.sort((a,b)=>b.length-a.length)
}

function rim(patch:Patch,walls:Set<string>,patches:Patch[]):Rim {
  const {index,region,geometry}=patch
  const loops=boundary(geometry)
  const points=loops[0]
  if (!points || points.length<24 || points.some(p=>!walls.has(address(p))))
    throw Error('Detached cardiac opening '+region)
  if (loops.length>1) {
    const small=loops[1]
    if (index!==1 || region!==10 || loops.length!==2 || small.length!==3 ||
      small.some(p=>p.distanceTo(small[0])>.002) || !points.some(p=>small.some(q=>p.equals(q))))
      throw Error('Unexpected cardiac opening '+region)
    const seal=new BufferGeometry().setFromPoints(small)
    surfaceNormals(seal)
    patches.push({index,region,geometry:seal})
  }
  const normal=new Vector3(), center=new Vector3()
  for (let i=0;i<points.length;i++) {
    center.add(points[i])
    normal.add(new Vector3().crossVectors(points[i],points[(i+1)%points.length]))
  }
  const radius=Math.sqrt(normal.length()/(2*Math.PI))
  if (radius<.003 || radius>.022) throw Error('Invalid cardiac rim area')
  return {index,region,points,center:center.divideScalar(points.length),normal:normal.normalize(),radius}
}

export async function epicardium(buffer:ArrayBuffer) {
  const {scene}=await new GLTFLoader().parseAsync(buffer,'')
  const mesh=scene.children[0]
  if(!(mesh instanceof Mesh)||mesh.name!=='Epicardium') throw Error('Missing epicardial wall')
  mesh.material.dispose()
  const geometry:BufferGeometry=mesh.geometry
  const {position,_fibre,_region}=geometry.attributes
  if(position.count!==67395||_fibre?.count!==position.count||_region?.count!==position.count||
    !geometry.index || geometry.index.count!==134806*3 || geometry.index.array.some(i=>i>=position.count))
    throw Error('Incomplete myocardium')
  surfaceNormals(geometry)
  return geometry
}

export async function decodeHeart(buffer:ArrayBuffer,exterior?:BufferGeometry,pause?:()=>Promise<void>) {
  const {scene}=await new GLTFLoader().parseAsync(buffer,'')
  const patches:Patch[]=[], rims:Rim[]=[]
  const centers=new Map<Chamber,Vector3>()
  for (const part of scene.children) {
    await pause?.()
    const index=cavity[part.name as keyof typeof cavity]
    if (!(part instanceof Group) || index==null || centers.has(index)) throw Error('Unknown cardiac cavity')
    const walls=new Set<string>()
    centers.set(index,new Box3().setFromObject(part).getCenter(new Vector3()))
    const caps:Patch[]=[]
    for (const child of part.children) {
      if (!(child instanceof Mesh)) throw Error('Missing chamber wall')
      const mesh:Mesh<BufferGeometry,Material>=child
      const region=mesh.material.userData.regionId
      mesh.material.dispose()
      const patch={index,region,geometry:mesh.geometry}
      if (region<7 || region===11) {
        const pos=mesh.geometry.attributes.position, p=new Vector3()
        for (let i=0;i<pos.count;i++) walls.add(address(p.fromBufferAttribute(pos,i)))
        patches.push(patch)
      } else caps.push(patch)
    }
    for(const cap of caps) {
      rims.push(rim(cap,walls,patches))
      cap.geometry.dispose()
    }
  }
  function get(index:Chamber,region:number) {
    const found=rims.find(r=>r.index===index && r.region===region)
    if(!found) throw Error('Missing valve or inlet '+index+'/'+region)
    return found
  }
  for(const [a,b,tag] of [[0,1,8],[4,5,7]] as const) {
    const x=get(a,tag), y=get(b,tag)
    if(x.center.distanceTo(y.center)>.004 || x.normal.dot(y.normal)>-.9) throw Error('Unpaired atrioventricular rims')
  }
  if (centers.size!==4 || rims.length!==12 || get(0,16).center.z<=get(0,17).center.z ||
    Math.min(get(4,12).center.x,get(4,13).center.x)<=Math.max(get(4,14).center.x,get(4,15).center.x))
    throw Error('Invalid cardiac orientation')
  return {centers,patches,rims,exterior,get,dispose(){ exterior?.dispose(); patches.forEach(p=>p.geometry.dispose()) }}
}
