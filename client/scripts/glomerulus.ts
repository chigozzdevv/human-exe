import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { MeshoptSimplifier as simplify } from 'meshoptimizer'
import { Box3,BufferAttribute,BufferGeometry } from 'three'
import { seal } from './renal/seal.ts'
import { glomerularPaths } from './renal/loops.ts'
import { saveMesh } from './glb.ts'

const sha='2c0a6f005aad31991fa247dea4602b258e9f0416990596ff604b80045882f52e'
const source='https://doi.org/10.48539/HBM523.RDFD.869'
const bytes=readFileSync(process.argv[2])
if(createHash('sha256').update(bytes).digest('hex')!==sha) throw Error('Expected glomerulus.glb from '+source)
const end=20+bytes.readUint32LE(12)
const file=JSON.parse(bytes.subarray(20,end).toString())
function accessor(index:number) {
  const a=file.accessors[index]
  const offset=bytes.byteOffset+end+8+(a.byteOffset??0)+(file.bufferViews[a.bufferView].byteOffset??0)
  if(a.componentType===5126) return new Float32Array(bytes.buffer,offset,3*a.count)
  return a.componentType===5123?new Uint16Array(bytes.buffer,offset,a.count):new Uint32Array(bytes.buffer,offset,a.count)
}
const arteriole:BufferGeometry[]=[]
let loops:ReturnType<typeof glomerularPaths>|undefined
const raw:(Float32Array|Uint32Array)[]=[],accessors:object[]=[],meshes:object[]=[]
await simplify.ready
for(let k=0;k<file.meshes.length;k++){
  const prim=file.meshes[k].primitives[0]
  const points=accessor(prim.attributes.POSITION)
  const faces=accessor(prim.indices)
  const keys=new Map<number,number>()
  const merged=new Float32Array(points.length)
  const index=new Uint32Array(faces.length)
  // A 17-bit grid per axis joins the duplicate vertices created by the source exporter.
  const grid=(v:number)=>Math.round(v*1e6)+65536
  for(let i=0;i<faces.length;i++) {
    const j=faces[i]*3
    const key=(grid(points[j])*131072+grid(points[j+1]))*131072+grid(points[j+2])
    let id=keys.get(key)
    if(id===undefined) {
      id=keys.size
      keys.set(key,id)
      merged[id*3]=points[j]
      merged[id*3+1]=points[j+1]
      merged[id*3+2]=points[j+2]
    }
    index[i]=id
  }
  const target=k===2?126000:k<2?7000:4800
  const [out,error]=simplify.simplify(index,merged.subarray(0,keys.size*3),3,target*3,.0018,['LockBorder'])
  const [mapping,count]=simplify.compactMesh(out)
  const pos=new Float32Array(count*3)
  for(let i=0;i<mapping.length;i++) if(mapping[i]<count) pos.set(merged.subarray(3*i,3*i+3),mapping[i]*3)
  const g=new BufferGeometry().setAttribute('position',new BufferAttribute(pos,3))
  g.setIndex(new BufferAttribute(out,1))
  if(k<2)arteriole.push(g.clone().scale(1000,1000,1000))
  const mesh=k===2?seal(g.scale(1000,1000,1000)):g
  if(k===2){
    loops=glomerularPaths(mesh,arteriole[0],arteriole[1])
    mesh.scale(.001,.001,.001)
  }
  const positions=mesh.attributes.position.array as Float32Array
  const indices=Uint32Array.from(mesh.index!.array)
  const box=new Box3().setFromArray(positions)
  console.log(k,faces.length/3,out.length/3,error.toPrecision(2))
  const offset=raw.length
  raw.push(positions,indices)
  accessors.push({bufferView:offset,componentType:5126,type:'VEC3',count:positions.length/3,min:box.min.toArray(),max:box.max.toArray()},
    {bufferView:offset+1,componentType:5125,type:'SCALAR',count:indices.length})
  meshes.push({primitives:[{attributes:{POSITION:offset},indices:offset+1}]})
}
let offset=0
const bufferViews=raw.map(buffer=>{
  const view={buffer:0,byteOffset:offset,byteLength:buffer.byteLength}
  offset+=buffer.byteLength
  return view
})
const asset={
  version:'2.0',generator:'Human.exe',
  copyright:'Heidi Schlehlein, Human Reference Atlas, 3D Glomerulus FTU v1.0 (2026), CC BY 4.0 https://creativecommons.org/licenses/by/4.0/',
  extras:{source,sha,changes:'Welded and simplified geometry, closed small capillary gaps, fitted illustrative parallel paths and removed source materials.'},
}
if(!loops)throw Error('Missing capillary bed')
file.scenes[0].extras={...file.scenes[0].extras,...loops}
saveMesh('glomerulus',{asset,scene:0,scenes:file.scenes,nodes:file.nodes,meshes,buffers:[{byteLength:offset}],bufferViews,accessors},raw)
