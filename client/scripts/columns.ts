import { gzipSync,gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { restore,retain } from '../src/viewer/atlas/restore.ts'

type Block = { buffer:number, byteOffset?:number, byteLength:number }
interface Layout {
  accessors:{bufferView?:number,count:number,type:string,componentType:number,byteOffset?:number}[]
  bufferViews:(Block & {byteStride?:number,extensions?:{EXT_meshopt_compression?:Block}})[]
}

function ranges(source:Buffer) {
  if(source.length<20||source.toString('ascii',0,4)!=='glTF')return []
  const end=20+source.readUInt32LE(12)
  const {accessors,bufferViews}:Layout=JSON.parse(source.toString('utf8',20,end))
  return bufferViews.flatMap((view,i)=>{
    if(view.extensions||view.buffer!==0||view.byteStride||view.byteLength<512)return []
    const a=accessors.find(a=>a.bufferView===i)
    if(!a||a.byteOffset)return []
    const lanes=a.type==='SCALAR'?1:a.type==='VEC3'?3:a.type==='VEC4'?4:0
    const size=a.componentType===5123?2:a.componentType===5125||a.componentType===5126?4:0
    const offset=end+8+(view.byteOffset??0)
    return a.count*lanes*size===view.byteLength&&offset%size===0?[[offset,a.count,lanes,size]]:[]
  }).sort(([a],[b])=>a-b)
}

function sharedViews(source:Buffer,overview:Buffer) {
  function views(data:Buffer) {
    const end=20+data.readUInt32LE(12)
    const {bufferViews}:Layout=JSON.parse(data.toString('utf8',20,end))
    return bufferViews.flatMap(view=>{
      const {buffer,byteOffset=0,byteLength:size}=view.extensions?.EXT_meshopt_compression??view
      const offset=end+8+byteOffset
      if(buffer!==0||size<512||offset+size>data.length)return []
      const block=data.subarray(offset,offset+size)
      const hash=createHash('sha256').update(block).digest('hex')
      return [{offset,size,hash,block}]
    })
  }
  const blocks=new Map(views(overview).map(view=>[view.hash,view]))
  const shared:number[][]=[]
  let end=0
  for(const {hash,block,offset,size} of views(source).sort((a,b)=>a.offset-b.offset)){
    const match=blocks.get(hash)
    if(offset<end||!match||!match.block.equals(block))continue
    shared.push([offset,size,match.offset])
    end=offset+size
  }
  return shared
}

export function compress(source:Buffer,original:Buffer,overview?:Buffer) {
  const shared=overview&&sharedViews(source,overview)
  const columns=ranges(source).filter(([offset])=>!shared?.some(([start])=>start===offset))
  if(!columns.length&&!shared?.length)return {buffer:original}
  const data=Uint8Array.from(source)
  for(const [offset,size] of shared??[])data.fill(0,offset,offset+size)
  for(const [offset,count,lanes,size] of columns){
    const length=count*lanes
    const words=size===2?new Uint16Array(data.buffer,offset,length):new Uint32Array(data.buffer,offset,length)
    const shift=32-size*8
    const copy=words.slice()
    // Difference the original bit patterns so even floating-point coordinates round-trip exactly.
    for(let axis=0;axis<lanes;axis++){
      let previous=0,k=offset+axis*count*size
      for(let i=axis;i<length;i+=lanes,k++){
        const word=copy[i],delta=(word-previous)<<shift>>shift
        const zigzag=(delta<<1)^(delta>>31)
        for(let b=0;b<size;b++)data[k+b*count]=zigzag>>>(8*b)
        previous=word
      }
    }
  }
  const buffer=gzipSync(data,{level:6})
  if(buffer.byteLength+JSON.stringify({columns,shared}).length>=original.byteLength)return {buffer:original}
  const bytes=Uint8Array.from(gunzipSync(buffer)).buffer
  const retained=overview&&shared?retain(Uint8Array.from(overview).buffer,shared):undefined
  const decoded=restore(bytes,{bytes:source.length,columns,shared},retained)
  if(!source.equals(new Uint8Array(decoded)))throw Error('Atlas changed during transfer encoding')
  return {buffer,columns,shared}
}
