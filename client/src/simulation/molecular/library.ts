import type { Selection } from './program.ts'
import branches from '../../../../data/parameters/molecular/branches.json' with {type:'json'}
import compounds from '../../../../data/parameters/molecular/compounds.json' with {type:'json'}
import proteins from '../../../../data/parameters/molecular/proteins.json' with {type:'json'}
import scenes from '../../../../data/parameters/molecular/scenes.json' with {type:'json'}

export interface Structure {
  name:string
  atoms:(number|string)[][]
  bonds:number[][]
  sha256:string
}
export interface Compound extends Structure { cid:number }
export interface Protein extends Structure {
  id:string
  count:number
  trace:number[][][]
  names:string[]
  axis?:number[]
  contacts:number[][]
}
export interface Scene {
  title:string
  mode:'conversion'|'carrier'|'binding'|'exchange'|'channel'|'reference'
  environment:'cytosol'|'membrane'|'plasma'|'nucleus'|'erythrocyte'|'mitochondrion'|'reticulum'
  structure:string
  compounds?:string[]
  orient?:number[][]
  section:string
  partition?:string
  explanation:string
  evidence:string
  source:string
}
function lookup<T>(collection:Record<string,T>,key:string):T {
  if(!Object.hasOwn(collection,key))throw RangeError('Unknown molecular asset '+key)
  return collection[key]
}
export function compound(key:string){return lookup<Compound>(compounds,key)}
export function protein(id:string){return lookup<Protein>(proteins,id)}
export function scene(name:string){return lookup<Scene>(scenes as Record<string,Scene>,name)}

export function credits(items:Selection|Selection[]){
  const links:Record<string,string>={}
  for(const item of Array.isArray(items)?items:[items])for(const step of [item,...item.next??[]]){
    const script=scene(step.scene)
    const model=protein(script.structure)
    links[script.title]=script.source
    links['PDB '+model.id]='https://www.rcsb.org/structure/'+model.id
    if(script.partition)links['Clearance reference']=lookup(branches,script.partition).source
    for(const name of script.compounds??[]){
      const c=compound(name)
      links['PubChem · '+c.name]='https://pubchem.ncbi.nlm.nih.gov/compound/'+c.cid
    }
  }
  return links
}
