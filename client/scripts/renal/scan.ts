import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import ref from '../../../data/parameters/nephron.json' with {type:'json'}

const folder=process.argv[2]
if(!folder)throw Error('Supply the folder containing the image and label TIFF stacks')
const {image,annotation,imageHash,annotationHash,origin,width,reduction}=ref.tomography
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex')

function stack(name:string,digest:string,bits:number){
  const data=readFileSync(join(folder,name))
  if(sha(data)!==digest)throw Error('Unexpected scan contents in '+name)
  const be=data[0]===77
  const short=(i:number)=>be?data.readUInt16BE(i):data.readUInt16LE(i)
  const long=(i:number)=>be?data.readUInt32BE(i):data.readUInt32LE(i)
  const offsets:number[]=[]
  for(let at=long(4);at;){
    const tags=new Map<number,number>()
    const end=at+2+12*short(at)
    for(let i=at+2;i<end;i+=12)if(long(i+4)===1)tags.set(short(i),short(i+2)===3?short(i+8):long(i+8))
    const start=tags.get(273)
    if(!start||tags.get(256)!==512||tags.get(257)!==512||tags.get(258)!==bits||
      tags.get(259)!==1||tags.get(279)!==512*512*bits/8)throw Error('Unexpected TIFF plane')
    offsets.push(start)
    at=long(end)
  }
  if(offsets.length!==512)throw Error('Incomplete renal scan')
  return (x:number,y:number,z:number)=>bits===16?short(offsets[z]+2*(512*y+x)):data[offsets[z]+512*y+x]
}

const voxel=stack(image,imageHash,16)
const mask=stack(annotation,annotationHash,8)
const offset=origin.map(v=>v-width*reduction/2)
const content=Buffer.alloc(width**3)
let index=0
for(let k=0;k<width;k++)for(let j=0;j<width;j++)for(let i=0;i<width;i++){
  const x=offset[0]+i*reduction,y=offset[1]+j*reduction,z=offset[2]+k*reduction
  let sum=0,labels=0
  for(let a=0;a<reduction;a++)for(let b=0;b<reduction;b++)for(let c=0;c<reduction;c++){
    sum+=voxel(x+a,y+b,z+c)
    labels+=mask(x+a,y+b,z+c)
  }
  const value=Math.max(0,Math.min(15,Math.round((sum/reduction**3-5250)/216)))
  content[index++]=value+(labels*2>=reduction**3?16:0)
}
const dir='../studio/assets/interiors/'
const manifest=JSON.parse(readFileSync(dir+'manifest.json','utf8'))
manifest.kidney=sha(content)
writeFileSync(dir+'kidney.vol',content)
writeFileSync(dir+'manifest.json',JSON.stringify(manifest,null,2)+'\n')
console.log('Kidney cortex ·',content.length,'samples ·',manifest.kidney)
