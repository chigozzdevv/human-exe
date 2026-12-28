import type { Body,Frame } from '#player'
import type { Depiction,Observation,Places } from '../activity.ts'
import { revision } from '../revision.ts'
import type { CorticalTarget } from './library.ts'
import { slowMotion } from './timing.ts'
import { term } from './terms.ts'

export interface CorticalView {
  target:CorticalTarget
  phase:number
  place?:string
}

function ramp(t:number,a:number,b:number){
  return Math.min(1,Math.max(0,(t-a)/(b-a)))
}

export function cortex(base:Depiction,target:CorticalTarget,from:number,start:number,end:number,exit:number,retime:(n:number)=>number):Depiction {
  if(!base.sections.barrier||!(from<start&&start<end&&end<=exit))throw Error('Missing cortical passage')
  const terminal=target==='terminal'
  const synaptic=target!=='neuron'
  const kind=target==='excitatory'?'excitatory':'inhibitory'
  const label=terminal?'Axon terminal':kind==='excitatory'?'Excitatory synapse':'Inhibitory synapse'
  const contact='The teal axon terminal faces the peach neuron at a contact classified as '+kind+' in H01. The two surfaces come from segmented tissue.'
  const neuron='The peach neuron and nearby capillary come from the H01 human cortex reconstruction.'
  const section='This electron micrograph comes from the same H01 tissue at 4 nm per pixel. The colors mark segmented cell boundaries. A section samples one depth in the tissue.'
  const limit=' The molecular structure comes from a separate reference. Its precise position in this sample is unknown.'
  const choices=new Map<string,{phase:number,label:string,detail:string}>()
  const labels:Record<string,string>={}
  const clips={...base.clips}
  const terms:Record<string,string>=Object.assign(Object.create(null),base.terms)
  const at=(x:number)=>retime(from+x*(start-from))
  function stop(id:string,name:string,a:number,b:number,phase:number,description:string,aliases:string[]){
    if(base.places[id]||clips[id])throw Error('Duplicate cortical location '+id)
    choices.set(id,{phase,label:name,detail:description+limit})
    labels[id]=name
    clips[id]=[at(a),at(b)]
    for(const alias of [name,...aliases])terms[term(alias)]??=id
  }
  stop('neuron','Cortical neuron',0,synaptic?.371:.677,synaptic?.372:.708,neuron,
    ['neurons','brain cell','neuronal membrane','nerve cell','cellular level','cells','cell','brain cells','cell surface'])
  if(synaptic)stop('contact',label,.371,.677,.723,contact,
    ['synapse','a synapse','synaptic contact','synaptic cleft','bouton','axon terminal','presynaptic membrane',kind+' synapse'])
  stop('micrograph','Electron micrograph',.677,1,1,section+' '+(synaptic?contact:neuron),
    ['microscopy','electron microscopy','EM','electron microscope','synaptic section','H01','tissue section','microscope image'])
  function locations(guide:Places){return {...guide,places:{...guide.places,...labels},terms}}
  const guide=base.guide?(body:Body)=>locations(base.guide!(body)):undefined
  let previous:Frame|undefined,result:Observation
  function sample(frame:Frame):Observation {
    if(frame===previous)return result
    const lock=frame.inspecting?choices.get(frame.view):undefined
    const o=base.sample(lock?{...frame,view:'barrier'}:frame)
    const phase=lock?.phase??(frame.inspecting?0:ramp(o.progress,from,start)*(exit===end?
      Number(o.progress<=end):1-ramp(o.progress,end,exit)))
    const site=(o.visit??o.medicine)?.site
    const place=lock?frame.view:phase>.847?'micrograph':phase>.561&&synaptic?'contact':phase>.262?'neuron':undefined
    const focus=place&&site==='barrier'&&(o.molecular?.weight??0)<.5?choices.get(place):undefined
    previous=frame
    if(phase<=0)return result=o
    const cortical={target,phase,place:focus?place:undefined}
    if(!focus)return result={...o,cortical}
    return result={...o,cortical,inspection:lock?frame.view:o.inspection,cue:focus.label,detail:focus.detail}
  }
  return {...base,...locations(base),guide,clips,sample}
}

export function neuralInterval(base:Depiction){
  const [left,right]=base.sections.barrier
  const [start,end]=base.sections.binding
  if(!base.timing||Math.abs(right-start)>1e-8)throw Error('The receptor must follow the neural tissue')
  const from=left+.387*(right-left)
  return {from,start,end,window:{start:from,end:start,extra:.081}}
}

export function neuralBinding(base:Depiction,target:CorticalTarget):Depiction {
  const {from,start,end,window}=neuralInterval(base)
  const {points,intervals,retime}=slowMotion(base.timing!,[],[window])
  const source='nerve-'+revision([base.source,target,points])
  const depiction={...base,source,timing:points,sections:intervals(base.sections),clips:intervals(base.clips??{}),nativeSections:base.sections}
  return cortex(depiction,target,from,start,end,end,retime)
}
