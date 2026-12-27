import { createHash } from 'node:crypto'
import { Vector3 } from 'three'
import { archive,blocks,type Grid } from './archive.ts'
import { anchor,chunks,map3 } from './volume.ts'

const pitch=[512,512,1056]
const size=[8061,5569,165],block=[128,128,64]
const file='blood_vessels_segmented/512x512x1056/0.shard'
const digest='018bf9e9e64e7e33847b08d5bb7029c6b9d7abc34d95f48b30d9bd7035a7e41e'

export async function mask(cache:string,lo:Grid=[-360,-190,-40],hi:Grid=[420,440,145]){
  const input=await archive(cache).source(file)
  if(createHash('sha256').update(input).digest('hex')!==digest)throw Error('Changed H01 vessel mask')
  const low=map3(i=>Math.max(0,Math.floor((anchor[i]+1000*lo[i])/pitch[i])))
  const high=map3(i=>Math.min(size[i],Math.ceil((anchor[i]+1000*hi[i])/pitch[i])))
  const start=map3(i=>Math.floor(low[i]/block[i]))
  const stop=map3(i=>Math.floor((high[i]-1)/block[i]))
  const grid=map3(i=>Math.ceil(size[i]/block[i]))
  const [nx,ny,nz]=map3(i=>high[i]-low[i]+2)
  const plane=nx*ny
  const coefficient=[1,nx,plane]
  const zero=map3(i=>((low[i]-.5)*pitch[i]-anchor[i])*.001)
  const point=(i:number)=>new Vector3(zero[0]+i%nx*.512,zero[1]+Math.floor(i/nx)%ny*.512,zero[2]+Math.floor(i/plane)*1.056)
  function index(p:Vector3){
    return p.toArray().reduce((sum,v,i)=>sum+coefficient[i]*Math.round((v-zero[i])*1000/pitch[i]),0)
  }
  const occupied=new Uint8Array(plane*nz)
  const root=index(new Vector3(10,15,3))
  const active:number[]=[]
  for(const {q,raw}of blocks(input,5,chunks(start,stop,grid))){
    const [x,y,z]=map3(i=>block[i]*q[i]-low[i]+1)
    const [w,h,d]=map3(i=>Math.min(block[i],size[i]-q[i]*block[i]))
    if(raw.length!==8*w*h*d)throw Error('Invalid H01 vessel block')
    const voxels=new Uint32Array(raw.buffer,raw.byteOffset,raw.length/4)
    for(let j=0;j<voxels.length;j+=2){
      if(!voxels[j])continue
      const i=j/2,u=x+i%w,v=y+Math.floor(i/w)%h,k=z+Math.floor(i/(w*h))
      if(u<=0||u>=nx-1||v<=0||v>=ny-1||k<=0||k>=nz-1)continue
      const slot=u+v*nx+k*plane
      if(slot===root&&voxels[j]!==688)throw Error('Missing H01 vessel 688')
      occupied[slot]=255
      active.push(slot)
    }
  }
  if(!occupied[root])throw Error('No vascular mask at the cortical exchange')
  const hops:{at:number,cost:number}[]=[]
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
    if(!i&&!j&&!k)continue
    const at=i+j*nx+k*plane
    const cost=Math.round(Math.hypot(i*.512,j*.512,k*1.056)*10)
    hops.push({at,cost})
  }
  const selected=[root]
  occupied[root]=254
  for(const v of selected)for(const {at}of hops)if(occupied[v+at]===255){
    occupied[v+at]=254
    selected.push(v+at)
  }
  for(const i of active)if(occupied[i]===255)occupied[i]=0
  const cells=Uint32Array.from(selected).sort()
  // Two chamfer sweeps estimate distance to the edge of the segmented lumen in tenths of a micrometre.
  const lower=hops.filter(v=>v.at<0)
  for(const step of [1,-1]){
    for(let j=0;j<cells.length;j++){
      const i=cells[step===1?j:cells.length-1-j]
      let d=occupied[i]
      for(const {at,cost} of lower)d=Math.min(d,occupied[i+at*step]+cost)
      occupied[i]=d
    }
  }
  return {root,cells,hops,occupied,point,index,nx,ny,plane,file,digest}
}

export type Mask=Awaited<ReturnType<typeof mask>>
