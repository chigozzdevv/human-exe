import type { Selection } from './program.ts'
import branches from '../../../../data/parameters/molecular/branches.json' with {type:'json'}
import compounds from '../../../../data/parameters/molecular/compounds.json' with {type:'json'}
import matches from '../../../../data/parameters/molecular/matches.json' with {type:'json'}
import proteins from '../../../../data/parameters/molecular/proteins.json' with {type:'json'}
import scenes from '../../../../data/parameters/molecular/scenes.json' with {type:'json'}

export interface Structure {
  name:string
  atoms:(readonly (number|string)[])[]
  bonds:number[][]
  charges?:number[][]
  sha256:string
}
export type Compound=Structure&{hydration?:{distance:number,source:string}}&({cid:number,template?:string}|{pdb:string}|{ccd:string})
export interface Protein extends Structure {
  id:string
  link?:string
  count:number
  context?:number
  landmark?:string
  coordination?:number[][]
  trace:number[][][]
  names:string[]
  axis?:number[]
  membrane?:{source:string,offset:number,normal:number[],segments:number}
  contacts:number[][]
}
export interface Scene {
  title:string
  mode:'conversion'|'carrier'|'binding'|'exchange'|'channel'|'reference'
  environment:'cytosol'|'membrane'|'plasma'|'nucleus'|'erythrocyte'|'extracellular'|'mitochondrion'|'reticulum'
  structure:string
  comparison?:string
  omitLigand?:boolean
  compounds?:string[]
  aliases?:string[]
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
export function correspondence(a:string,b:string){return lookup<number[][]>(matches,a+'/'+b)}
export function compound(key:string){return lookup<Compound>(compounds,key)}
export function protein(id:string){return lookup<Protein>(proteins,id)}
export function scene(name:string){return lookup<Scene>(scenes as Record<string,Scene>,name)}

export function residue(model:Protein,omitLigand=false){
  if(!model.landmark||model.count&&!omitLigand)return
  const [chain,code]=model.landmark.split('.')
  const label=code.slice(0,1)+code.slice(1).toLowerCase()
  return {prefix:chain+'.'+code+'.',label:label+' on chain '+chain}
}

export function credits(items:Selection|Selection[]){
  const links:Record<string,string>={}
  const selections=Array.isArray(items)?items:[items]
  for(const s of selections)if(s.turnover)Object.assign(links,lookup(branches,s.turnover).references)
  const anchors=selections.flatMap(item=>[item,...item.then??[]])
  for(const item of anchors)for(const step of [item,...item.next??[]]){
    const script=scene(step.scene)
    const model=protein(script.structure)
    links[script.title]=script.source
    if(model.link)links[model.id]=model.link
    else links['PDB '+model.id]='https://www.rcsb.org/structure/'+model.id
    if(model.membrane)links['UniProt · '+model.membrane.source]='https://www.uniprot.org/uniprotkb/'+model.membrane.source
    if(script.partition)links['Clearance reference']=lookup(branches,script.partition).source
    for(const name of script.compounds??[]){
      const c=compound(name)
      if(c.hydration){
        links[c.name+' · Hydration']=c.hydration.source
        links['PubChem · Water']='https://pubchem.ncbi.nlm.nih.gov/compound/962'
      }
      if('pdb'in c)links[c.name+' · '+c.pdb]='https://www.rcsb.org/structure/'+c.pdb
      else if('ccd'in c)links[c.name+' · '+c.ccd]='https://www.rcsb.org/ligand/'+c.ccd
      else {
        links['PubChem · '+c.name]='https://pubchem.ncbi.nlm.nih.gov/compound/'+c.cid
        if(c.template)links['Template · '+c.template]='https://www.rcsb.org/ligand/'+c.template
      }
    }
  }
  return links
}
