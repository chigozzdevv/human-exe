import { execFileSync } from 'node:child_process'
import { mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { gzipSync } from 'node:zlib'
import { generate } from './export.ts'
import { fittedTract } from '../tract.ts'
import { testFit } from './check.ts'

const target='../studio/assets/alignment/abdomen'
const bodies=['female','male'] as const

function motion(input:Buffer,count:number) {
  const stride=count*16,steps=input.length/stride
  if(!Number.isInteger(steps)||steps<2||steps>256)throw Error('Invalid abdominal fit')
  const ids=new Uint16Array(count)
  const origin=new Float32Array(3*count)
  const delta=new Int16Array(3*count*(steps-1))
  for(let k=0;k<steps;k++)for(let j=0;j<count;j++){
    const at=k*stride+16*j
    const index=input.readFloatLE(at)
    if(k && ids[j]!==index)throw Error('Mismatched surface')
    ids[j]=index
    for(let i=0;i<3;i++){
      const p=input.readFloatLE(at+4*(i+1))
      if(!Number.isFinite(p))throw Error('Invalid point')
      const n=3*j+i
      if(!k){origin[n]=p*.001;continue}
      const d=Math.round((p-origin[n]*1000)*100)
      if(Math.abs(d)>32767)throw Error('Excessive displacement')
      delta[3*count*(k-1)+n]=d
    }
  }
  return Buffer.concat([Buffer.from(Uint16Array.of(count,steps).buffer),Buffer.from(ids.buffer),Buffer.from(origin.buffer),Buffer.from(delta.buffer)])
}

export function encode(dir:string) {
  return bodies.map(body=>{
    const shape=motion(readFileSync(join(dir,body+'.shape')),1584)
    const tube=readFileSync(join(dir,body+'.tube'))
    if(tube.length!==shape.readUInt16LE(2)*374*16)throw Error('Incomplete bowel motion')
    const poses=new Int16Array(tube.length/4)
    for(let j=0;j<poses.length;j++){
      const v=Math.round((tube.readFloatLE(4*j)-(j%4===1?1024:0))*100)
      if(!Number.isFinite(v)||Math.abs(v)>32767)throw Error('Invalid section pose')
      poses[j]=v
    }
    return gzipSync(Buffer.concat([shape,Buffer.from(poses.buffer)]),{level:9})
  })
}

export async function install(dir:string) {
  const completed=encode(dir)
  await testFit(64,Uint8Array.from(fittedTract(undefined,completed)).buffer)
  mkdirSync(target,{recursive:true})
  for(const [i,body] of bodies.entries())writeFileSync(join(target,body+'.bin.gz'),completed[i])
}

if(process.argv[1]?.endsWith('/abdomen/fit.ts')){
  const dir=mkdtempSync(join(tmpdir(),'abdomen-'))
  try{
    await generate(dir)
    for(const body of bodies)execFileSync('cargo',['run','--locked','--release','--bin','abdomen','--',join(dir,body+'.mesh')],{stdio:'inherit'})
    await install(dir)
  }finally{rmSync(dir,{recursive:true,force:true})}
}
