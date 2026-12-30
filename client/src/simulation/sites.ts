import type { Frame } from '#player'
import type { Reference } from './molecular/reference.ts'
import type { Scene,Protein } from './molecular/library.ts'
import { archive } from '#data'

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
  if(!Object.hasOwn(archive.sites,key)) throw RangeError('Unsupported binding site '+key)
  return archive.sites[key]
}

export function siteId({run,view}:Frame) {
  if(run.track)return
  const sites:Readonly<Record<string,string>>=run.chemistry.sites
  if(Object.hasOwn(sites,view))return sites[view]
}

export function receptorPose(frame:{view:string,progress:number,inspecting:boolean}) {
  return frame.view==='adenosine'||!frame.inspecting&&frame.progress<.49?'adenosine':'receptor'
}

export function describeSite(site:BindingSite):[string,string] {
  if(site.membrane?.source==='P31639')return ['SGLT2 · '+site.id,site.name+' is bound to the sodium–glucose transporter on the luminal surface of a proximal tubule cell. PDB '+site.id+' supplies a fixed pose. The orientation in this membrane is illustrative. This view gives no local drug concentration or occupancy.']
  return [site.target+' · '+site.id,site.name+' bound to the '+site.target+' in PDB '+site.id+
    '. The structural snapshot shows the recorded binding pose. It cannot measure occupancy or predict a response in this body.']
}
