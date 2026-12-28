import { existsSync,mkdirSync,readFileSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import compounds from '../../../studio/assets/bindings/compounds.json' with {type:'json'}
import proteins from '../../../studio/assets/bindings/proteins.json' with {type:'json'}
import scenes from '../../../data/parameters/molecular/scenes.json' with {type:'json'}
import type { Compound } from '../../src/simulation/molecular/library.ts'
import { lipid,type Lipid } from './lipid.ts'
import { extended,type Extension } from './extension.ts'
import { cleavage } from './cleavage.ts'
import { transRing } from './ring.ts'
import { matchAtoms } from './mapping.ts'
import { conformer,digest as structuresDigest } from './compound.ts'
import { hydroxyl,type Hydroxyl } from './hydroxyl.ts'
import { structure,type Selection } from './structure.ts'
import { dictionary,polymer,protonated,type Protonated,type Component,type Chain } from './residue.ts'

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

const molecules:Record<string,Compound>={},structures:Record<string,unknown>={}
type Reference=(Lipid|Component|(Chain&{extension?:Extension})|Hydroxyl|Protonated|{cid:number,name:string,sha256:string,conformer?:string,trans?:number[]})&{aliases?:string[],equivalence?:Compound['equivalence'],hydration?:{distance:number,count?:number,source:string}}
const archive=(id:string)=>source(id+'.cif','https://files.rcsb.org/download/'+id+'.cif')

async function prediction(id:string,ref:NonNullable<Selection['prediction']>){
  const file=join(folder,id+'.cif')
  if(!existsSync(file)&&process.argv.includes('--fetch')){
    const {offset,size}=ref
    const end=offset+size-1
    const url='https://ftp.ebi.ac.uk/pub/databases/alphafold/v6/UP000005640_9606_HUMAN_v6.tar'
    const response=await fetch(url,{headers:{Range:'bytes='+offset+'-'+end},signal:AbortSignal.timeout(90000)})
    if(response.status!==206||!response.headers.get('content-range')?.startsWith('bytes '+offset+'-'+end+'/')){
      await response.body?.cancel()
      throw Error('Recheck the human proteome archive index for '+id)
    }
    writeFileSync(file,gunzipSync(new Uint8Array(await response.arrayBuffer()),{maxOutputLength:6_000_000}))
  }
  return readFileSync(file,'utf8')
}

async function reference(ref:Reference) {
  if('ester'in ref)return lipid(ref,molecules)
  if('pdb'in ref){
    const raw=await archive(ref.pdb)
    const {extension}=ref
    return extension?extended({...ref,extension},raw,await archive(extension.tail.pdb)):polymer(ref,raw)
  }
  if('template'in ref){
    const raw=await source(ref.template+'.cif','https://files.rcsb.org/ligands/download/'+ref.template+'.cif')
    return 'protonate'in ref?protonated(ref,raw):hydroxyl(ref,raw)
  }
  if('ccd'in ref)return dictionary(ref.ccd,await source(ref.ccd+'.cif','https://files.rcsb.org/ligands/download/'+ref.ccd+'.cif'))
  const prepare=(text:string)=>{
    const base=conformer(ref.cid,text,ref.conformer)
    return ref.trans?transRing(base,ref.trans):base
  }
  if(ref.conformer){
    if(!/^[A-F0-9]{16}$/.test(ref.conformer))throw Error('Invalid PubChem conformer for '+ref.name)
    const raw=await source(ref.conformer+'.sdf','https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/'+ref.conformer+'/SDF')
    return prepare(raw)
  }
  const raw=await source(ref.cid+'.sdf','https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/'+ref.cid+'/SDF?record_type=3d')
  return prepare(raw)
}

for(const [id,ref] of Object.entries<Reference>(compounds)){
  const model=await reference(ref)
  if(model.sha256!==ref.sha256)throw Error('Recheck compound coordinates for '+ref.name)
  molecules[id]={name:ref.name,aliases:ref.aliases,equivalence:ref.equivalence,hydration:ref.hydration,...model}
}
for(const [id,ref] of Object.entries(proteins) as [string,Selection][]){
  const entry=ref.pdb??id
  const raw=ref.prediction?await prediction(entry,ref.prediction):await archive(entry)
  // The human CYP3A4 deposition supplies standard amino acid bond definitions absent from predicted structures.
  const templates=ref.prediction?await archive('1TQN'):raw
  if(ref.prediction&&proteins['1TQN'].sha256!==structuresDigest(templates))throw Error('Check residue bond definitions')
  const model=structure(entry,ref,raw,templates)
  if(model.sha256!==ref.sha256)throw Error('Recheck PDB revision '+id)
  const group=ref.group
  if(!!model.count!==!!group?.name)throw Error('Missing or misplaced component description in '+id)
  if(group)for(const key of [group.chemical,...group.others??[]]){
    if(key&&!Object.hasOwn(molecules,key))throw Error('Unknown compound '+key+' in '+id)
  }
  structures[id]=model
}
const matches:Record<string,number[][]>={}
for(const script of Object.values(scenes)){
  if(!('compounds'in script))continue
  const ids=script.compounds
  if(script.mode==='cleavage'){
    if(ids.length!==3)throw Error('Two products required for '+script.title)
    const [a,b,c]=ids
    matches[a+'/'+b+'+'+c]=cleavage(molecules[a],molecules[b],molecules[c])
    continue
  }
  if(script.mode!=='conversion')continue
  for(let i=1;i<ids.length;i++){
    const a=ids[i-1],b=ids[i]
    matches[a+'/'+b]=matchAtoms(molecules[a],molecules[b])
  }
}
for(const [name,data] of [['compounds',molecules],['proteins',structures],['matches',matches]] as const){
  writeFileSync(new URL(name+'.json',output),JSON.stringify(data)+'\n')
  console.log('Prepared',Object.keys(data).length,name)
}
