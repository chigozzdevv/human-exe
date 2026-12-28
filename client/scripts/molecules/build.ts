import { existsSync,mkdirSync,readFileSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import compounds from '../../../studio/assets/bindings/compounds.json' with {type:'json'}
import proteins from '../../../studio/assets/bindings/proteins.json' with {type:'json'}
import { conformer } from './compound.ts'
import { structure } from './structure.ts'

const folder=process.argv[2]
if(!folder)throw Error('Supply a source directory, optionally followed by --fetch')
const output=new URL('../../../data/parameters/molecular/',import.meta.url)
mkdirSync(folder,{recursive:true})
mkdirSync(output,{recursive:true})
async function source(name:string,url:string) {
  const file=join(folder,name)
  if(!existsSync(file)&&process.argv.includes('--fetch')){
    const response=await fetch(url,{signal:AbortSignal.timeout(90000)})
    if(!response.ok)throw Error('Fetch failed for '+name+' ('+response.status+')')
    writeFileSync(file,new Uint8Array(await response.arrayBuffer()))
  }
  return readFileSync(file,'utf8')
}

const molecules:Record<string,unknown>={},structures:Record<string,unknown>={}
for(const [id,{cid,name,sha256}] of Object.entries(compounds)){
  const raw=await source(cid+'.sdf','https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/'+cid+'/SDF?record_type=3d')
  const model=conformer(cid,raw)
  if(model.sha256!==sha256)throw Error('Recheck PubChem coordinates for '+name)
  molecules[id]={name,...model}
}
for(const [id,ref] of Object.entries(proteins)){
  const raw=await source(id+'.cif','https://files.rcsb.org/download/'+id+'.cif')
  const model=structure(id,ref,raw)
  if(model.sha256!==ref.sha256)throw Error('Recheck PDB revision '+id)
  structures[id]=model
}
for(const [name,data] of [['compounds',molecules],['proteins',structures]] as const){
  writeFileSync(new URL(name+'.json',output),JSON.stringify(data)+'\n')
  console.log('Prepared',Object.keys(data).length,name)
}
