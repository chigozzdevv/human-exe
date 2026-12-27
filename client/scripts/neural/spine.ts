import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gzipSync,gunzipSync } from 'node:zlib'
import { registerFrame, posterior } from '../../src/viewer/atlas/registration.ts'
import { load } from '../vascular/source.ts'
import { solid, carve, type Solid } from '../alignment/solid.ts'
import { canal } from './canal.ts'
import { cord } from './cord.ts'
import fits from '../../../data/parameters/tract.json' with {type:'json'}
import source from '../../../studio/assets/atlas/manifest.json' with {type:'json'}

const target='../studio/assets/alignment/spine'
mkdirSync(target,{recursive:true})

for(const body of ['female','male'] as const){
  const axis=canal(body)
  const cutting=axis.cutters(146)
  const center=cord(process.argv[2],axis)
  const back=fits[body].back
  const capture=(result:Solid,key:string)=>{
    const raw=result.getMesh()
    const p=raw.vertProperties
    if(raw.numProp!==3||result.status()!=='NoError')throw Error('Invalid spinal mesh '+key)
    for(let i=0;i<p.length;i+=3){
      if(key!=='pelvis')p[i+2]+=posterior(p[i+1],back)
    }
    return {position:Array.from(p,v=>Math.round(v*10000)),index:Array.from(raw.triVerts)}
  }
  for(const gain of ['anatomy','overview'] as const){
    const id=`${gain}-${body}` as const
    const parts=await load(id)
    const patch=JSON.parse(gunzipSync(readFileSync('../studio/assets/alignment/'+id+'.json.gz')).toString())
    const meshes:Record<string,ReturnType<typeof capture>>={spinal_cord:capture(center.solid,'spinal_cord')}
    for(const [key,mesh]of parts){
      if(!key.startsWith('spine_')&&key!=='pelvis')continue
      if(key in patch.shifts)throw Error('Expected unmodified spinal landmarks on '+id)
      registerFrame(body,key,mesh.geometry,mesh.matrixWorld)
      const before=solid(mesh)
      const after=carve(before,cutting)
      const intersection=after.intersect(center.solid)
      if(!intersection.isEmpty()||after.volume()<.8*before.volume())throw Error('Canal reconstruction failed for '+id+' '+key)
      meshes[key]=capture(after,key)
      intersection.delete()
      after.delete()
      before.delete()
    }
    if(Object.keys(meshes).length!==5)throw Error('Missing spinal group on '+id)
    const spatial={source:source[id],back,levels:center.levels,meshes}
    writeFileSync(target+'/'+id+'.json.gz',gzipSync(JSON.stringify(spatial),{level:9}))
    console.log(id,center.solid.numTri(),'cord triangles')
  }
  for(const tool of cutting)tool.delete()
  center.solid.delete()
}
