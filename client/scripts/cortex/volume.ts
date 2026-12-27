import { spatialCode,type Archive,type Grid,type Shards } from './archive.ts'

export const anchor:Grid=[2447328,502944,34122]

type Scale={resolution:Grid,chunk_sizes:Grid[],compressed_segmentation_block_size:Grid,
  encoding:string,key:string,sharding:Shards,size:Grid}

export function map3(apply:(axis:number)=>number):Grid{return [apply(0),apply(1),apply(2)]}

export function chunks(min:Grid,max:Grid,grid:Grid) {
  const list=new Map<number,Grid>()
  for(let z=min[2];z<=max[2];z++)for(let y=min[1];y<=max[1];y++)for(let x=min[0];x<=max[0];x++){
    const point:Grid=[x,y,z]
    list.set(spatialCode(point,grid),point)
  }
  return list
}

function decode(bytes:Buffer,level:Scale,fill:(x:number,y:number,z:number,value:number)=>void) {
  const words=new Uint32Array(bytes.buffer,bytes.byteOffset,bytes.length/4)
  if(words[0]!==1)throw Error('Missing H01 label channel')
  const [bx,by,bz]=level.compressed_segmentation_block_size
  const [gx,gy,gz]=map3(i=>level.chunk_sizes[0][i]/level.compressed_segmentation_block_size[i])
  for(let i=0;i<gx*gy*gz;i++){
    const x=(i%gx)*bx,y=(Math.floor(i/gx)%gy)*by,z=Math.floor(i/(gx*gy))*bz
    const word=words[1+i*2]
    const bits=word>>>24,offset=1+words[2+i*2]
    const table=1+(word&0xffffff),mask=2**bits-1
    for(let k=0;k<bx*by*bz;k++) {
      const bit=k*bits
      const label=table+2*((words[offset+(bit>>5)]>>>(bit&31))&mask)
      if(label+1>=words.length)throw Error('Invalid H01 cell index')
      fill(x+(k%bx),y+(Math.floor(k/bx)%by),z+Math.floor(k/(bx*by)),words[label]+words[label+1]*4294967296)
    }
  }
}

export async function volume(inputs:Archive,path:string,pitch:number,radius:number,center:Grid=[0,0,0]) {
  const info=JSON.parse(String(await inputs.source(path+'/info')))
  const level:Scale=info.scales.find((s:Scale)=>s.resolution[0]===pitch)
  if(!level||level.encoding!=='compressed_segmentation'||info.data_type!=='uint64')throw Error(path+' has changed')
  const delta=level.resolution
  const shape=level.chunk_sizes[0]
  const stride=map3(i=>Math.ceil(level.size[i]/shape[i]))
  const origin=map3(i=>Math.max(0,Math.floor((anchor[i]+center[i]*1000-radius)/delta[i])))
  const stop=map3(i=>Math.min(level.size[i],Math.ceil((anchor[i]+center[i]*1000+radius)/delta[i])))
  const [nx,ny,nz]=map3(i=>stop[i]-origin[i])
  const voxels=new Float64Array(nx*ny*nz)
  const list=chunks(map3(i=>Math.floor(origin[i]/shape[i])),map3(i=>Math.floor((stop[i]-1)/shape[i])),stride)
  const data=await inputs.shards(path+'/'+level.key,level.sharding,new Set(list.keys()))
  if(data.size!==list.size)throw Error(`Found ${data.size} of ${list.size} H01 blocks`)
  for(const [key,v] of list) {
    const [dx,dy,dz]=map3(i=>shape[i]*v[i]-origin[i])
    decode(data.get(key)!,level,(u,v,w,id)=>{
      const x=dx+u,y=dy+v,z=dz+w
      if(x>=0&&x<nx&&y>=0&&y<ny&&z>=0&&z<nz)voxels[x+nx*(y+ny*z)]=id
    })
  }
  const zero=map3(i=>(origin[i]+.5)*delta[i]-anchor[i])
  function at(x:number,y:number,z:number){
    const u=Math.round((x*1000-zero[0])/delta[0]),v=Math.round((y*1000-zero[1])/delta[1]),w=Math.round((z*1000-zero[2])/delta[2])
    return u<0||u>=nx||v<0||v>=ny||w<0||w>=nz?0:voxels[u+nx*(v+ny*w)]
  }
  return {delta,nx,ny,nz,voxels,zero,at}
}

export type Volume=Awaited<ReturnType<typeof volume>>
