import { execFileSync } from 'node:child_process'
import { mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { bloodSource,territoryFolder } from './registry.ts'
import { territories } from './territory.ts'
import { supply } from './supply.ts'
import { selectedBodies } from './archive.ts'

const bodies=selectedBodies(process.argv[2])
const dir=mkdtempSync(join(tmpdir(),'perfusion-'))
try{
  const files:string[]=[]
  for(const body of bodies)files.push(...await territories(dir,body))
  execFileSync('cargo',['run','--locked','--release','--bin','pleura','--',...files],{stdio:'inherit'})
  const packed=bodies.map(body=>{
    const lungs:Record<string,string>={}
    for(const side of ['left','right']){
      const file=join(dir,body+'-'+side+'.paths')
      lungs['lung_'+side[0]]=supply(JSON.parse(readFileSync(file,'utf8')))
    }
    return gzipSync(JSON.stringify({source:bloodSource(body),lungs}))
  })
  mkdirSync(territoryFolder,{recursive:true})
  for(const [i,body]of bodies.entries())writeFileSync(join(territoryFolder,body+'.json.gz'),packed[i])
}finally{
  rmSync(dir,{recursive:true,force:true})
}
