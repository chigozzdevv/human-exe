import { createHash } from 'node:crypto'
import { mkdirSync,readFileSync,writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import atlas from '../../../studio/assets/atlas/manifest.json' with {type:'json'}
import { aligned } from '../alignment/pack.ts'
import { folder,signature } from './archive.ts'
import { identify } from './parts.ts'
import { junctions } from './contact.ts'
import { forest,type Parent } from './topology.ts'
import { exteriorSkin,fitSpace } from './space.ts'
import { field,shares } from './field.ts'

const [table,directory,selection]=process.argv.slice(2)
if(!table||!directory)throw Error('Supply the HRA Vessel.csv and the BodyParts3D 4.0 is_a OBJ directory')
if(selection&&!['male','female'].includes(selection))throw Error('Unknown reference body '+selection)
mkdirSync(folder,{recursive:true})

async function load(id:string){
  const raw=readFileSync('../studio/assets/atlas/'+id+'.glb')
  const digest=createHash('sha256').update(raw).digest('hex')
  if(digest!==atlas[id as keyof typeof atlas])throw Error('Unknown reference '+id)
  const model=await prepare(Uint8Array.from(aligned(raw,id,digest,{arbor:false})).buffer,id)
  return {id,model,parts:identify(model,table,directory)}
}

type Level=Awaited<ReturnType<typeof load>>
function scan({parts,model}:Level) {
  const items=parts.map(({i,key,label,hepatic,record,radius,tree,vein,branches})=>({
    i,key,label,hepatic,record,radius,tree,vein,branches:[...branches.keys()],
  }))
  return {items,joints:junctions(parts,model.vessels!,model.parts.get('skin')!)}
}

function data({id,model,parts}:Level,tree:Parent[],ratio:Float64Array,tier:'full'|'light',outer?:ReturnType<typeof exteriorSkin>){
  const network=field(model.vessels!,parts,tree,tier,fitSpace(model,parts,outer),ratio)
  const {links}=network
  const output=gzipSync(JSON.stringify({source:signature(id),network}))
  const grafts=links.filter(t=>t.sleeve).length
  console.log(id,links.length,'vascular regions,',grafts,'fitted connections,',output.length,'bytes')
  return output
}

async function reference(id:string){
  const level=await load(id)
  const map=scan(level)
  level.model.dispose()
  return map
}

async function full(id:string,other:ReturnType<typeof scan>){
  const high=await load(id)
  const tree=forest(scan(high),other)
  const ratio=shares(tree,high.parts)
  // The reduced male skin has only the inner lining, so both levels use the full outer surface.
  const outer=high.model.vessels!.body==='male'?exteriorSkin(high.model):undefined
  const pack=data(high,tree,ratio,'full',outer)
  high.model.dispose()
  return {pack,tree,ratio,outer}
}

for(const body of ['female','male']){
  if(selection&&selection!==body)continue
  const overview='overview-'+body,detail='anatomy-'+body
  const broad=await reference(overview)
  const {pack,tree,ratio,outer}=await full(detail,broad)
  const light=await load(overview)
  const lower=data(light,tree,ratio,'light',outer)
  light.model.dispose()
  writeFileSync(folder+'/'+detail+'.json.gz',pack)
  writeFileSync(folder+'/'+overview+'.json.gz',lower)
}
