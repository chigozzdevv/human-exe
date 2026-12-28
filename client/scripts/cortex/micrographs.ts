import { createHash } from 'node:crypto'
import { decode } from 'jpeg-js'
import { release,type Archive,type Grid,type Shards } from './archive.ts'
import { anchor,chunks,map3,type Volume } from './volume.ts'
import { neuron } from './contacts.ts'
import type { meshParts } from '../glb.ts'

const root='4nm_raw/'
const side=640
type Input={size:Grid,resolution:Grid,key:string,encoding:string,sharding:Shards,chunk_sizes:Grid[]}

export async function micrograph(input:Archive,location:Grid,labels:Volume,axon?:number) {
  const meta=JSON.parse(String(await input.source(root+'info')))
  const layer:Input=meta.scales[0]
  const pitch=layer.resolution
  if(meta.data_type!=='uint8'||layer.encoding!=='jpeg'||pitch.join()!=='4,4,33')throw Error('Unexpected H01 electron micrograph format')
  const chunk=layer.chunk_sizes[0]
  const start=map3(i=>Math.floor((anchor[i]+location[i]*1000)/pitch[i])-(i===2?0:side/2))
  const grid=map3(i=>Math.ceil(layer.size[i]/chunk[i]))
  const selected=chunks(map3(i=>Math.floor(start[i]/chunk[i])),map3(i=>Math.floor((start[i]+(i===2?0:side-1))/chunk[i])),grid)
  const data=await input.shards(root+layer.key,layer.sharding,new Set(selected.keys()))
  const [w,h,d]=chunk
  const bytes=new Uint8Array(side*side*2)
  const origin=map3(i=>(start[i]*pitch[i]-anchor[i])*.001)
  const height=origin[2]+pitch[2]*.0005
  let pixels=0,pre=0,post=0
  for(const [key,[i,j,k]] of selected){
    const block=data.get(key)
    if(!block)throw Error('Missing H01 micrograph block')
    const image=decode(block,{useTArray:true,formatAsRGBA:false,tolerantDecoding:false,maxResolutionInMP:1})
    if(image.width!==w||image.height!==h*d)throw Error('Unexpected H01 section dimensions')
    const z=start[2]-k*d
    for(let v=0;v<h;v++)for(let u=0;u<w;u++){
      const a=i*w+u-start[0],b=j*h+v-start[1]
      if(a<0||a>=side||b<0||b>=side)continue
      const row=2*(a+side*b)
      bytes[row]=image.data[3*(u+w*(v+h*z))]
      const segment=labels.at(origin[0]+(a+.5)*pitch[0]*.001,origin[1]+(b+.5)*pitch[1]*.001,height)
      if(segment===neuron){bytes[row+1]=255;post++}
      else if(segment===axon){bytes[row+1]=128;pre++}
      pixels++
    }
  }
  if(pixels!==side**2||post<1200||axon&&pre<1200)throw Error('Incomplete H01 micrograph or missing cell labels')
  const sha256=createHash('sha256').update(bytes).digest('hex')
  const metaData={source:release+root+layer.key,pitch,start,side,sha256}
  return {bytes,metaData}
}

export function appendImage({info,raw}:ReturnType<typeof meshParts>,image:Awaited<ReturnType<typeof micrograph>>){
  const bufferView=info.bufferViews.length
  const buffer=info.buffers[0]
  const {bytes,metaData}=image
  info.bufferViews.push({buffer:0,byteOffset:buffer.byteLength,byteLength:bytes.byteLength})
  buffer.byteLength+=bytes.byteLength
  raw.push(new Uint32Array(bytes.buffer))
  return {...metaData,bufferView}
}
