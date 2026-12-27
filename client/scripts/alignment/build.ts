import { writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { load } from '../vascular/source.ts'
import source from '../../../studio/assets/atlas/manifest.json' with {type:'json'}
import { fit } from './fit.ts'
import { adjust, anatomy } from './space.ts'

const requested=process.argv.slice(2)
const all=Object.keys(source).filter(id=>/^(overview|anatomy)-/.test(id))
for(const id of requested.length?requested:all) {
  if(!all.includes(id)) throw Error('Unsupported reference')
  const parts=await load(id)
  console.log(id)
  const atlas=id==='overview-male'?await load('anatomy-male'):parts
  const skin=atlas.get('skin')!
  const body=id.endsWith('-female')?'female':'male'
  const shifts=fit(parts,skin,body==='female')
  const frame=anatomy(parts,skin,body,shifts)
  for(const [name,mesh] of parts){
    if(!/^((arteries|veins)_(leg_[lr]|arm_[lr]|pelvis|thorax|abdomen)|aorta|vena_cava_inferior)$/.test(name))continue
    const changes=adjust(name,mesh,frame)
    if(changes.length)shifts[name]=changes
  }
  const data={source:source[id as keyof typeof source],shifts}
  writeFileSync('../studio/assets/alignment/'+id+'.json.gz',gzipSync(JSON.stringify(data)))
}
