import complexes from '../../../data/parameters/receptor.json' with {type:'json'}
import { profile } from './oral.ts'
import type { Reference } from './molecular/reference.ts'
import { term } from './molecular/terms.ts'
import type { Scene,Protein } from './molecular/library.ts'
import sites from '../../../data/parameters/sites.json' with {type:'json'}

export interface BindingSite {
  reference:Reference
  id:string
  name:string
  target:string
  count:number
  ligand:string
  compound?:string
  url:string
  sha256:string
  atoms:(number|string)[][]
  names:string[]
  polar:number[][]
  shell:boolean
  metal:number[][]
  bonds:number[][]
  trace:number[][][]
  plane?:Protein['membrane']
  cortical?:Scene['cortical']
  environment?:Scene['environment']
  membrane?:{source:string,spans:number[][],helices:number[][]}
}

export function bindingSite(key?:string):BindingSite|undefined {
  if(!key)return
  if(!Object.hasOwn(sites,key)) throw RangeError('Unsupported binding site '+key)
  return sites[key as keyof typeof sites] as BindingSite
}

export function namesSite(site:BindingSite,request:string){
  const name=term(request.replace(/^(?:(?:show|follow|focus on|go to|zoom into|zoom in on|highlight|inspect|take me to)(?: me)? )?(?:the )?/,''))
  const target=site.target.replace(/^(?:(?:human|murine|porcine|rabbit|stabilized|hamster) )+/,'')
  return [site.id,'pdb '+site.id,'structure '+site.id,site.target,target,site.name+' molecule',
    site.name+' binding','bound '+site.name,site.name+' binding site',site.name+' structure'].some(s=>term(s)===name)
}

export const directedSites={
  receptor:complexes.caffeine.id,
  adenosine:complexes.adenosine.id,
  cyp:profile.solutes.caffeine.enzyme,
}

export function receptorPose(frame:{view:string,progress:number,inspecting:boolean}) {
  return frame.view==='adenosine'||!frame.inspecting&&frame.progress<.49?'adenosine':'caffeine'
}

export function describeSite(site:BindingSite):[string,string] {
  if(site.membrane?.source==='P31639')return ['SGLT2 · '+site.id,site.name+' is bound to the sodium–glucose transporter on the luminal surface of a proximal tubule cell. PDB '+site.id+' supplies a fixed pose. The orientation in this membrane is illustrative. This view gives no local drug concentration or occupancy.']
  return [site.target+' · '+site.id,site.name+' bound to the '+site.target+' in PDB '+site.id+
    '. The structural snapshot shows the recorded binding pose. It cannot measure occupancy or predict a response in this body.']
}
