import { gzipSync,gunzipSync } from 'node:zlib'
import { restore } from '../src/viewer/atlas/restore.ts'

interface Layout {
  accessors:{bufferView?:number,count:number,type:string,componentType:number,byteOffset?:number}[]
  bufferViews:{buffer:number,byteOffset?:number,byteLength:number,byteStride?:number,extensions?:unknown}[]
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

export function compress(source:Buffer,original:Buffer) {
  const columns=ranges(source)
  if(!columns.length)return {buffer:original}
  const data=Uint8Array.from(source)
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
  if(buffer.byteLength+JSON.stringify(columns).length>=original.byteLength)return {buffer:original}
  const bytes=Uint8Array.from(gunzipSync(buffer)).buffer
  const decoded=restore(bytes,{bytes:source.length,columns})
  if(!source.equals(new Uint8Array(decoded)))throw Error('Atlas changed during transfer encoding')
  return {buffer,columns}
}
