import {closeSync,createReadStream,openSync,readSync} from 'node:fs'
import {createHash} from 'node:crypto'

const digest='f447c9d1dfeec0f76b45e176ffc7a4391323bee42cea416def08727c0c79a9ef'
export const source='https://doi.org/10.5281/zenodo.17360859'

function labels(fd:number){
  function read(offset:number,n:number){
    const data=Buffer.alloc(n)
    if(readSync(fd,data,0,n,offset)!==n)throw Error('Incomplete liver volume')
    return data
  }
  const header=read(0,232)
  if(header.toString('ascii',0,4)!=='VSS2'||header.readUInt32LE(56)!==18336||
    header.readUInt32LE(60)!==19536||header.readUInt32LE(64)!==21)throw Error('Unexpected VAST geometry')
  const root=Number(header.readBigUInt64LE(184))
  const nodes=new Map<number,Buffer>()
  // The first reduced level preserves the section spacing and halves both in-plane dimensions.
  function tile(x:number,y:number,z:number){
    let at=root
    for(const shift of [8,4,0]){
      if(!nodes.has(at))nodes.set(at,read(at+4096,32768))
      const index=(x>>shift&15)+16*(y>>shift&15)+256*(z>>shift&15)
      at=Number(nodes.get(at)!.readBigUInt64LE(8*index))
      if(!at)return
    }
    const metadata=read(at,10)
    const type=metadata.readUInt32LE()
    if(type===258)return new Uint16Array(4096).fill(metadata.readUInt16LE(8))
    if(type!==2)throw Error('Unsupported VAST label block')
    const bytes=read(at+8,8192)
    return new Uint16Array(bytes.buffer,bytes.byteOffset,4096)
  }
  return tile
}

export async function liverVolume(file:string){
  if(!file)throw Error('Supply the uncompressed mito_er_prediction_corrected_all_yuna.vsseg file')
  const hash=createHash('sha256')
  for await(const chunk of createReadStream(file,{highWaterMark:1<<20}))hash.update(chunk)
  if(hash.digest('hex')!==digest)throw Error('Expected the original Xing and Bader human liver labels')
  const fd=openSync(file,'r')
  const x0=7609,y0=1066,radius=265,depth=21
  const nx=2*radius+1,ny=nx,nz=depth+2
  const delta=[16,16,50],zero=[-radius*16,-radius*16,-depth*50]
  const voxels=new Uint8Array(nx*ny*nz)
  const counts=Array.from({length:depth},()=>[0,0])
  try{
    const tile=labels(fd)
    for(let by=(y0-radius)>>4;by<=(y0+radius)>>4;by++){
      for(let bx=(x0-radius)>>4;bx<=(x0+radius)>>4;bx++){
        for(let bz=0;bz<2;bz++){
          const block=tile(bx,by,bz)
          if(!block)continue
          for(const [i,id] of block.entries()){
            if(!id)continue
            if(id>2)throw Error('Unexpected label '+id)
            const x=16*bx+(i&15)-x0,y=y0-16*by-((i>>4)&15),z=16*bz+(i>>8)
            if(z>=depth||x*x+y*y>(radius-2)**2)continue
            voxels[radius+x+nx*(radius+y+ny*(depth-z))]=id
            counts[z][id-1]++
          }
        }
      }
    }
  }finally{closeSync(fd)}
  if(counts.some(pair=>pair.includes(0))||voxels[radius+nx*(radius+ny*depth)]!==1)
    throw Error('Missing tissue at the liver landmark')
  const meta={
    source,digest,sections:[299,319],anchor:[x0*2,y0*2,299],samplingNm:delta,unit:'µm',radius:radius*.016,counts,
    changes:'Registered reticulum and mitochondrial labels cropped to one field, recentered, smoothed and simplified.',
  }
  return {volume:{nx,ny,nz,delta,zero,voxels},meta}
}
