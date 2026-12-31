import { execFileSync } from 'node:child_process'
import { mkdirSync,mkdtempSync,rmSync,writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { folder,selectedBodies,signature,type Fit } from './archive.ts'
import { extract } from './extract.ts'
import { tree } from './tree.ts'
import { bronchi,stems } from './bronchi.ts'
import { seal } from './integrity.ts'
import { attachThroat,regions } from './larynx.ts'
import { facets } from './lumen.ts'
import { lobe } from './wall.ts'

const directory=process.argv[2]
if(!directory)throw Error('Supply the BodyParts3D 4.0 is_a OBJ directory')
const bodies=selectedBodies(process.argv[3])
const lungs=['lung_l','lung_r'] as const

function assemble(file:string,count:number,reference:Awaited<ReturnType<typeof extract>>) {
  const position:number[]=[],index:number[]=[]
  for(let i=0;i<count;i++){
    const part=lobe(file+'.lobe'+i)
    if(part.genus!==0 || part.volume<25 || part.debris>1)
      throw Error('Incomplete pulmonary surface '+file+' lobe '+i)
    const start=position.length/3
    for(const x of part.position)position.push(x)
    for(const j of part.index)index.push(start+j)
  }
  const shell={positions:Float32Array.from(position,v=>v*1e-7),indices:Uint32Array.from(index)}
  const faces=facets(shell,1000)
  const branches=tree(file,count,reference,count===2?'left':'right',faces)
  return {position,index,branches}
}

const dir=mkdtempSync(join(tmpdir(),'pleura-'))
try {
  const files:string[]=[]
  const references:Awaited<ReturnType<typeof extract>>[]=[]
  for(const body of bodies) {
    references.push(await extract(dir,body,directory))
    for(const id of lungs)files.push(join(dir,body+'-'+id+'.input'))
  }
  execFileSync('cargo',['run','--locked','--release','--bin','pleura','--',...files],{stdio:'inherit'})
  const packed=bodies.map((body,i)=>{
    const reference=references[i],meshes:Fit['meshes']={}
    for(const key of lungs) {
      const mesh=assemble(join(dir,body+'-'+key),key==='lung_l'?2:3,references[i])
      meshes[key]=mesh
      console.log(body,key,mesh.index.length/3,'triangles')
    }
    const {shell,airways,swallow,common,bounds}=reference
    const inlets=stems(body,airways,meshes)
    if(inlets.length!==airways.length)throw Error('Missing bronchial inlet')
    const throat=attachThroat(bronchi(shell,inlets),swallow,airways[0].markers[0])
    seal(throat.mesh,inlets.length)
    const airway=regions(throat,airways[0].markers[common-1])
    console.log(body,inlets.length,'airway outlets',throat.mesh.index.length/3,'faces')
    const fit:Fit={bounds,source:signature(body),frame:reference.frame,meshes,airway}
    return gzipSync(JSON.stringify(fit),{level:9})
  })
  mkdirSync(folder,{recursive:true})
  for(const [i,body] of bodies.entries())writeFileSync(join(folder,body+'.json.gz'),packed[i])
} finally {rmSync(dir,{recursive:true,force:true})}
