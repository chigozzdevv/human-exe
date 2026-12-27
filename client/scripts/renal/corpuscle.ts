import { MeshoptSimplifier as simplify } from 'meshoptimizer'
import { Mesh,type BufferGeometry } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { encodeMesh,meshParts } from '../glb.ts'
import type { ReferenceMesh } from '../reference.ts'
import { boundaries,geometry,meshData,rings } from '../../src/viewer/flow/collar.ts'
import { lumen } from './lumen.ts'
import { glomerulus } from '../../src/viewer/renal/tuft.ts'

function asset(bytes:Buffer) {
  return JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString()).asset
}

function join(vessel:BufferGeometry,continuation:BufferGeometry){
  const first=meshData(vessel)
  const second=meshData(continuation)
  const edges=rings(first).flat()
  const offset=first.points.length
  const match=new Map<number,number>()
  for(const rim of rings(second))for(const i of rim){
    const id=edges.find(j=>first.points[j].equals(second.points[i]))
    if(id!=null)match.set(i,id)
  }
  if(new Set(match.values()).size!==edges.length)throw Error('Incomplete efferent connection')
  for(const p of second.points)first.points.push(p)
  for(const i of second.index)first.index.push(match.get(i)??offset+i)
  const result=geometry(first)
  boundaries(result)
  return result
}

function reduce(name:string,items:BufferGeometry[],target:number) {
  const vertices:number[]=[],faces:number[]=[]
  for(const g of items){
    const coordinates=g.attributes.position.array as Float32Array
    const ids=Uint32Array.from(g.index!.array)
    const [index]=simplify.simplify(ids,coordinates,3,target*3,.015,['LockBorder'])
    const map=new Map<number,number>()
    for(const vertex of index){
      if(!map.has(vertex)){
        map.set(vertex,vertices.length/3)
        vertices.push(coordinates[3*vertex],coordinates[3*vertex+1],coordinates[3*vertex+2])
      }
      faces.push(map.get(vertex)!)
    }
  }
  return {name:'corpuscle_'+name,positions:Float32Array.from(vertices),indices:Uint32Array.from(faces)}
}

function copy(name:string,g:BufferGeometry):ReferenceMesh{
  return {name,positions:Float32Array.from(g.attributes.position.array),indices:Uint32Array.from(g.index!.array)}
}

export async function corpuscle(raw:Buffer){
  await simplify.ready
  const g=await glomerulus(Uint8Array.from(raw).buffer)
  const {layer,vessels}=g
  const parts=[
    reduce('inlet',[vessels.find(v=>v.incoming)!.mesh.geometry],1780),
    reduce('outlet',[join(vessels.find(v=>!v.incoming)!.mesh.geometry,layer.branches.geometry)],4180),
    reduce('tubule',[layer.wall.geometry],4270),
    reduce('capillaries',[g.tuft.geometry],11820),
    reduce('podocytes',g.cells.filter(cell=>cell!==g.tuft).map(m=>m.geometry),310),
  ]
  const blood=lumen(g)
  g.dispose()
  const source=asset(raw)
  async function pack(kidney:Buffer){
    const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(kidney).buffer,'')
    const anatomy=scene.children.map(m=>{
      if(!(m instanceof Mesh)||!m.matrix.equals(scene.matrix))throw Error('Unexpected transform in the urinary atlas')
      return copy(m.name,m.geometry)
    })
    const credits=asset(kidney)
    credits.copyright+=' '+source.copyright
    credits.extras.corpuscle={...source.extras,changes:source.extras.changes+
      ' Added the capsule and arteriole continuations, then reduced surfaces with all boundary vertices fixed.'}
    const {info,raw}=meshParts(credits,[...anatomy,...parts])
    return encodeMesh(info,raw)
  }
  return {pack,blood,source}
}
