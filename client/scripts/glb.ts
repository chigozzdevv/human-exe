import { Box3 } from 'three'
import type { ReferenceMesh } from './reference.ts'
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'

export function encodeMesh(asset:object,raw:(Float32Array|Uint32Array|Uint8Array)[]) {
  const header=Buffer.from(JSON.stringify(asset))
  const length=(header.length+3)&~3
  const size=raw.reduce((sum,v)=>sum+v.byteLength,0)
  const head=Uint32Array.of(0x46546c67,2,28+length+size,length,0x4e4f534a)
  const bin=Uint32Array.of(size,0x004e4942)
  return Buffer.concat([Buffer.from(head.buffer),header,Buffer.alloc(length-header.length,32),
    Buffer.from(bin.buffer),...raw.map(v=>Buffer.from(v.buffer,v.byteOffset,v.byteLength))])
}

export function meshParts(asset:object,parts:ReferenceMesh[],extras?:object) {
  const raw:(Float32Array|Uint32Array)[]=[],accessors:object[]=[],meshes:object[]=[]
  const nodes=parts.map(({name,positions,indices},mesh)=>{
    const box=new Box3().setFromArray(positions)
    const offset=raw.length
    raw.push(positions,indices)
    accessors.push({bufferView:offset,componentType:5126,type:'VEC3',count:positions.length/3,min:box.min.toArray(),max:box.max.toArray()},
      {bufferView:offset+1,componentType:5125,type:'SCALAR',count:indices.length})
    meshes.push({primitives:[{attributes:{POSITION:offset},indices:offset+1}]})
    return {name,mesh}
  })
  let offset=0
  const bufferViews=raw.map(buffer=>{
    const view={buffer:0,byteOffset:offset,byteLength:buffer.byteLength}
    offset+=buffer.byteLength
    return view
  })
  const info={asset,scene:0,scenes:[{nodes:nodes.map((_,i)=>i),extras}],nodes,meshes,
    buffers:[{byteLength:offset}],bufferViews,accessors}
  return {info,raw}
}

export function saveMesh(name:string,asset:object,raw:(Float32Array|Uint32Array)[]) {
  const model=encodeMesh(asset,raw)
  writeFileSync('../studio/assets/interiors/'+name+'.glb',model)
  console.log(name,model.length,createHash('sha256').update(model).digest('hex'))
}
