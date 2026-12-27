import { execFileSync } from 'node:child_process'
import { appendFileSync,mkdtempSync,rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Vector3 } from 'three'
import { reservoirVolume,storage } from '../../src/viewer/gut/storage.ts'
import type { Tract } from '../../src/viewer/gut/fit.ts'
import { generate } from './export.ts'

export function sample(file:string,tract:Tract,steps:number){
  const {axis,positions,sweep}=tract
  if(!sweep)throw Error('No intestinal motion')
  const pool=storage(tract)
  const output=new Float32Array(positions.count*3)
  const p=new Vector3(),q=new Vector3()
  for(let k=0;k<=steps;k++){
    const ml=1050*k/steps
    const {level,distention:t}=pool.fill(ml,37*k,.32)
    const held=reservoirVolume(pool.moved,pool.index,level)
    if(Math.abs(held-ml)>.001)throw Error('Liquid volume mismatch at '+ml+' mL')
    for(let j=0;j<positions.count;j++){
      p.fromBufferAttribute(positions,j)
      const u=axis.getW(j)
      if(u>=36)sweep.transform(p,u,t,p)
      else if(u>1)p.addScaledVector(q.fromBufferAttribute(pool.offset,j),t)
      p.multiplyScalar(1000).toArray(output,3*j)
    }
    appendFileSync(file,Buffer.from(output.buffer))
  }
}

export async function testFit(steps:number,candidate?:ArrayBuffer){
  if(!Number.isSafeInteger(steps)||steps<16||steps>1024)throw Error('Use 16 to 1024 intervals')
  const target=mkdtempSync(join(tmpdir(),'abdomen-check-'))
  try{
    await generate(target,(body,tract)=>{
      const series=join(target,body+'.frames')
      sample(series,tract,steps)
      console.log(body)
      execFileSync('cargo',['run','--quiet','--locked','--release','--bin','abdomen','--',join(target,body+'.mesh'),series],{stdio:'inherit'})
    },candidate)
  }finally{rmSync(target,{recursive:true,force:true})}
}

if(process.argv[1]?.endsWith('/abdomen/check.ts'))await testFit(Number(process.argv[2]??32))
