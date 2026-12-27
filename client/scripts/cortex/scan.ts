import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {decode} from 'jpeg-js'
import {archive,blocks} from './archive.ts'
import {anchor,chunks,map3} from './volume.ts'
import reference from '../../../data/parameters/cortex.json' with {type:'json'}

const cache=process.argv[2]
if(!cache)throw Error('Supply a directory for the H01 volume cache')
const source=archive(cache)
const {inputs,start,size,anchorNm}=reference
if(anchor.some((x,i)=>x!==anchorNm[i]))throw Error('Inconsistent H01 frame')
const [nx,ny,nz]=size
const count=nx*ny*nz
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex')

async function layer(name:keyof typeof inputs){
  const {file,sha256,chunk,shape,bits,reduction:r}=inputs[name]
  const data=await source.source(file)
  if(sha(data)!==sha256)throw Error('Changed H01 layer '+name)
  const first=map3(i=>Math.floor(start[i]*r[i]/chunk[i]))
  const end=map3(i=>Math.floor(((start[i]+size[i])*r[i]-1)/chunk[i]))
  const grid=map3(i=>Math.ceil(shape[i]/chunk[i]))
  const selected=chunks(first,end,grid)
  const plane=new Uint8Array(count)
  const em=name==='em'
  const occupied=new Set<number>()
  const stride=r[0]*r[1]*r[2]
  let received=0
  for(const {q,raw}of blocks(data,bits,selected,!em)){
    const [x,y,z]=map3(i=>chunk[i]*q[i]-start[i]*r[i])
    const [w,h,d]=map3(i=>Math.min(chunk[i],shape[i]-q[i]*chunk[i]))
    const image=em?decode(raw,{useTArray:true,formatAsRGBA:false,tolerantDecoding:false,maxResolutionInMP:1}):undefined
    if(image?(image.width!==w||image.height!==h*d):raw.length!==8*w*h*d)throw Error('Invalid H01 volume block')
    const ids=em?undefined:new Uint32Array(raw.buffer,raw.byteOffset,raw.length/4)
    for(let k=0;k<d;k++){
      const c=Math.floor((k+z)/r[2])
      if(c<0||c>=nz)continue
      for(let j=0;j<h;j++){
        const b=Math.floor((j+y)/r[1])
        if(b<0||b>=ny)continue
        for(let i=0;i<w;i++){
          const a=Math.floor((i+x)/r[0])
          if(a<0||a>=nx)continue
          const l=i+w*(j+h*k),index=a+nx*(b+ny*c)
          if(image)plane[index]=image.data[3*l]
          else if(ids){
            const id=ids[l*2]+4294967296*ids[l*2+1]
            if(id){
              occupied.add(id)
              plane[index]++
            }
          }
          received++
        }
      }
    }
  }
  if(em&&received!==count)throw Error('Incomplete H01 electron microscopy')
  if(!em)console.log(name,occupied.size,'labels,',plane.reduce((n,x)=>n+Number(x>0),0),'occupied samples')
  for(let i=0;i<plane.length;i++)plane[i]=em?
    Math.max(0,Math.min(15,Math.round((plane[i]-147)/2.6))):Math.round(3*plane[i]/stride)
  return plane
}

const em=await layer('em')
const somata=await layer('somata')
const vessels=await layer('vessels')
const content=Buffer.alloc(count)
for(let i=0;i<count;i++)content[i]=em[i]+(somata[i]<<4)+(vessels[i]<<6)
const dir='../studio/assets/interiors/'
const manifest=JSON.parse(readFileSync(dir+'manifest.json','utf8'))
manifest.cortex=sha(content)
writeFileSync(dir+'cortex.vol',content)
writeFileSync(dir+'manifest.json',JSON.stringify(manifest,null,2)+'\n')
console.log('Temporal cortex ·',content.length,'samples ·',manifest.cortex)
