import { execFileSync } from 'node:child_process'
import { mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname,join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { Vector3 } from 'three'
import type { Body } from '#player'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { referenceAtlas } from '../alignment/pack.ts'
import { registerChest,sourceChest } from '../alignment/airways.ts'
import { indexed } from '../alignment/solid.ts'
import { lining,location,pack,reference,unpack } from './lumen.ts'
import { selectedBodies } from './archive.ts'

async function reconstruct(body:Body,dir:string){
  const id='anatomy-'+body
  const model=await prepare(referenceAtlas(id),id)
  const chest=await registerChest(sourceChest(body),model)
  try{
    const {raw,digest}=reference(chest)
    const source=join(dir,body+'.raw')
    writeFileSync(source,raw)
    execFileSync('cargo',['run','--locked','--release','--bin','airway','--',source],{stdio:'inherit'})
    const input=unpack(readFileSync(join(dir,body+'.shell')))
    const initial=indexed(input.positions,input.indices)
    const reduced=initial.simplify(.065)
    const parts=reduced.decompose()
    try{
      if(initial.status()!=='NoError'||initial.genus()!==0||reduced.status()!=='NoError'||reduced.genus()!==0||
        parts.length!==1||Math.abs(reduced.volume()/initial.volume()-1)>.005)
        throw Error('Invalid airway topology for '+body)
      const {vertProperties:positions,triVerts:indices}=reduced.getMesh()
      const shell={positions,indices}
      const {faces,wall}=lining(shell)
      if(faces.some(wall.intersects))throw Error('Overlapping airway surfaces in '+body)
      const p=new Vector3(),q=new Vector3(),n=new Vector3()
      const centers=new Set<string>()
      for(const route of chest.airways)for(const marker of route.markers){
        const key=marker.toArray().join('/')
        if(centers.has(key))continue
        centers.add(key)
        p.copy(marker).multiplyScalar(1000)
        if(!wall.inside(p)||wall.nearest(p,q,n,.24)<.24)throw Error('Obstructed airway at '+key)
      }
      console.log(body,centers.size,'registered points in',faces.length,'faces')
      return [location(body),gzipSync(Buffer.concat([digest,pack(shell)]),{level:9})] as const
    }finally{
      for(const mesh of [...parts,initial,reduced])mesh.delete()
    }
  }finally{
    chest.release()
    for(const part of chest.surfaces)part.geometry.dispose()
    model.dispose()
  }
}

const dir=mkdtempSync(join(tmpdir(),'airway-'))
try{
  const files=[]
  for(const body of selectedBodies(process.argv[2]))files.push(await reconstruct(body,dir))
  for(const [file,bytes]of files){
    mkdirSync(dirname(file),{recursive:true})
    writeFileSync(file,bytes)
  }
}finally{
  rmSync(dir,{recursive:true,force:true})
}
