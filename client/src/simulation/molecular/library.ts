import type { Reference } from './reference.ts'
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
export type Compound=Structure&{
  aliases?:string[]
  coordination?:number[][]
  unspecifiedCharge?:boolean
  deposit?:{source:string,reference:Reference,target:string,chemical?:string,coordination?:number[][]}
  hydration?:{distance:number,count?:number,source:string}
  equivalence?:{unit:string,pmol:number,source:string}
}&(
  {cid:number,ester?:{backbone:string,chains:(string|null)[]},template?:string,protonate?:string[],conformer?:string,trans?:number[]}|
  {pdb:string,range?:number[],termini?:string[],modeled?:{from:number,template:string,cid:number,citation:string}}|
  {ccd:string}
)
export interface Protein extends Structure {
  group?:{name:string,chemical?:string,others?:string[]}
  reference:Reference
  id:string
  link?:string
  count:number
  context?:number
  landmark?:string
  modification?:string
  coordination?:number[][]
  trace:number[][][]
  names:string[]
  axis?:number[]
  pore?:{points:number[][],npa:string[],filter:string}
  membrane?:{source:string,offset:number,normal:number[],segments:number}
  contacts:number[][]
}
export type CorticalTarget='neuron'|'inhibitory'|'excitatory'|'terminal'
export interface Scene {
  cortical?:CorticalTarget
  title:string
  mode:'conversion'|'cleavage'|'carrier'|'binding'|'exchange'|'channel'|'reference'
  environment:'cytosol'|'membrane'|'plasma'|'nucleus'|'erythrocyte'|'extracellular'|'mitochondrion'|'reticulum'|'microsome'
  vicinity?:'brush'|'lumen'|'endplate'|'synapse'|'muscle'|'internal'|'redCell'|'vesicle'|'secretory'|'emulsion'|'endothelium'|'junction'|'presynaptic'
  structure:string
  comparison?:string
  comparisons?:string[][]
  permeation?:'inward'|'outward'
  omitLigand?:boolean
  compounds?:string[]
  isolates?:string[]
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
  const label=model.modification?model.modification[0]+model.modification.slice(1).toLowerCase()+' '+code.slice(3):
    code.slice(0,1)+code.slice(1).toLowerCase()
  return {prefix:chain+'.'+code+'.',label:label+' on chain '+chain}
}

export function compartment({environment}:Scene){
  if(environment==='mitochondrion')return {
    title:'Mitochondrion',aliases:['mitochondria','mitochondrial matrix','matrix','cristae','inner mitochondrial membrane'],
    text:'The inner membrane folds into cristae around the matrix. This cutaway illustrates their arrangement. The enzyme has its own structural reference.',
  }
  if(environment==='microsome'||environment==='reticulum')return {
    title:'Endoplasmic reticulum',aliases:['ER','smooth ER','reticulum','smooth endoplasmic reticulum'],
    text:'The cutaway shows the '+(environment==='reticulum'?'luminal':'cytosolic')+' side of a representative membrane. The exact orientation of the protein relative to this tubule is illustrative.',
  }
}

export function compoundCredits(links:Record<string,string>,name:string){
  const c=compound(name)
  if(c.hydration){
    links[c.name+' · Hydration']=c.hydration.source
    links['PubChem · Water']='https://pubchem.ncbi.nlm.nih.gov/compound/962'
  }
  if(c.equivalence)links[c.name+' · Activity units']=c.equivalence.source
  if('pdb'in c){
    links[c.name+' · '+c.pdb]='https://www.rcsb.org/structure/'+c.pdb
    if(c.modeled){
      const {cid,template,citation}=c.modeled
      links['Terminal template · '+template]='https://www.rcsb.org/structure/'+template
      links[c.name+' · Composition']=citation
      links[c.name+' · Chemical structure']='https://pubchem.ncbi.nlm.nih.gov/compound/'+cid
    }
  }else if('ccd'in c)links[c.name+' · '+c.ccd]='https://www.rcsb.org/ligand/'+c.ccd
  else{
    links['PubChem · '+c.name]='https://pubchem.ncbi.nlm.nih.gov/compound/'+c.cid
    if(c.ester)for(const name of new Set([c.ester.backbone,...c.ester.chains]))if(name)compoundCredits(links,name)
    if(c.conformer)links['Conformer · '+c.name]='https://pubchem.ncbi.nlm.nih.gov/rest/pug/conformers/'+c.conformer+'/SDF'
    if(c.template)links['Template · '+c.template]='https://www.rcsb.org/ligand/'+c.template
  }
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
    if(script.environment==='mitochondrion')links['Mitochondrial membranes']='https://pmc.ncbi.nlm.nih.gov/articles/PMC3161574/'
    if(script.environment==='microsome')links['Microsomal enzyme orientation']='https://pmc.ncbi.nlm.nih.gov/articles/PMC3682514/'
    if(script.environment==='microsome'||script.environment==='reticulum')links['Endoplasmic reticulum']='https://pmc.ncbi.nlm.nih.gov/articles/PMC8472773/'
    if(model.link)links[model.id]=model.link
    else links['PDB '+model.id]='https://www.rcsb.org/structure/'+model.id
    if(model.membrane)links['UniProt · '+model.membrane.source]='https://www.uniprot.org/uniprotkb/'+model.membrane.source
    if(model.group&&!script.omitLigand){
      if(model.group.chemical)compoundCredits(links,model.group.chemical)
      for(const other of model.group.others??[])compoundCredits(links,other)
    }
    if(script.partition)links['Clearance reference']=lookup(branches,script.partition).source
    for(const name of [...script.compounds??[],...script.isolates??[]])compoundCredits(links,name)
  }
  return links
}
