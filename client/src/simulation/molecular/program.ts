import type { Body,Frame,Shot } from '#player'
import type { Pathway } from '../exposure/path.ts'
import { names,type Site } from '../itinerary.ts'
import type { Depiction,Observation } from '../activity.ts'
import type { RecordedRun } from '../types.ts'
import { revision } from '../revision.ts'
import { compound,protein,scene,type Scene } from './library.ts'
import { allocation } from './partition.ts'
import { slowMotion } from './timing.ts'

interface Action {
  scene:string
  readings:string[]
}
export interface Selection extends Action {
  at:string
  after?:Site
  via?:Site[]
  next?:Action[]
  window?:[number,number]
  duration?:number
}
export interface Specimen { id:string,script:Scene }
export interface Molecular extends Specimen {
  sequence:Specimen[]
  phase:number
  weight:number
  levels:(number|null)[]
  locked:boolean
}

export function extend(path:Pathway,selection:Selection):Pathway {
  const {after,at}=selection
  if(!after)return path
  const index=path.areas.indexOf(after)
  if(index===-1||!Object.hasOwn(names,at)||path.areas.includes(at as Site))throw RangeError('Invalid molecular stop '+at)
  const areas=path.areas.slice()
  areas.splice(index+1,0,...selection.via??[],at as Site)
  return {...path,areas}
}

function ramp(x:number,start:number,end:number){
  const t=Math.max(0,Math.min(1,(x-start)/(end-start)))
  return t*t*(3-2*t)
}
type Reading=(frame:Frame)=>{text:string,level:number|null}
function reading(run:RecordedRun,key:string):Reading {
  if(key==='selected'){
    const fields=new Map(run.fields.map(f=>[f.key,reading(run,f.key)]))
    return frame=>fields.get(frame.signal)!(frame)
  }
  if(!Object.hasOwn(run.channels,key))throw RangeError('Unknown molecular reading '+run.track.title+' / '+key)
  const field=run.channels[key]
  let low=0,high=0
  for(const v of field.values)if(v!=null){low=Math.min(low,v);high=Math.max(high,v)}
  return (f:Frame)=>{
    const value=f.values[key]
    const level=value==null?null:high>low?(value-low)/(high-low):0
    const text=field.label+' '+(value==null?'unavailable':Number(value.toPrecision(4))+' '+field.unit)
    return {level,text}
  }
}

export function magnify(base:Depiction,run:RecordedRun,selection:Selection,shots:Shot[]):Depiction {
  const {at}=selection
  const host=base.sections[at]
  if(!host)throw Error('Missing molecular anchor for '+run.track.title+' / '+at)
  const stages=[selection,...selection.next??[]].map(({scene:id,readings})=>{
    const script=scene(id)
    const structure=protein(script.structure)
    const molecules=script.compounds?.map(compound)??[]
    const sample=readings.map(key=>reading(run,key))
    if(!sample.length)throw Error('No molecular readings for '+id)
    return {id,script,sample,molecules,digest:[structure.sha256,...molecules.map(m=>m.sha256)]}
  })
  const sequence=stages.map(({id,script})=>({id,script}))
  const window=selection.window??(at==='sinusoid'?[.332,.704]:[.366,.872])
  const [start,end]=window.map(t=>host[0]+t*(host[1]-host[0]))
  const timing=base.timing??linear(run,shots)
  const {retime,intervals,points,locations}=slowMotion(timing,[start,end],selection.duration??.196)
  const stops:Record<string,[number,number]>={molecule:[0,1]}
  const labels:Record<string,string>={molecule:'Molecular detail'}
  function stop(index:number,key:string,label:string,a:number,b:number) {
    let n=1,tag=key
    while(Object.hasOwn(labels,tag))tag=key+(++n)
    stops[tag]=[(index+a)/stages.length,(index+b)/stages.length]
    labels[tag]=label
  }
  for(const [index,{script,molecules}] of stages.entries()){
    stop(index,'protein',script.title,.16,.484)
    const period=.354/molecules.length
    for(const [i,m] of molecules.entries()){
      const name=i?(script.mode==='conversion'?'product':'partner'):'substrate'
      stop(index,name,m.name,.491+i*period,.491+(i+1)*period)
    }
  }
  const clips=intervals(base.clips??{})
  for(const [key,[a,b]] of Object.entries(stops))
    clips[key]=[retime(start+(end-start)*a),retime(start+(end-start)*b)]
  const source='mol-'+revision([base.source,selection,stages.map(s=>s.digest)])
  let previous:Frame|undefined,result:Observation
  function detail(frame:Frame):Observation {
    if(previous===frame)return result
    const lock=frame.inspecting&&Object.hasOwn(stops,frame.view)?stops[frame.view]:undefined
    const o=base.sample(lock?{...frame,view:at}:frame)
    const p=lock?(frame.view==='molecule'?.372/stages.length:(lock[0]+lock[1])/2):
      frame.inspecting?-1:(o.progress-start)/(end-start)
    const cursor=Math.min(1,Math.max(0,p))*stages.length
    const i=Math.min(stages.length-1,Math.floor(cursor))
    const phase=cursor-i
    const {id,script,sample}=stages[i]
    const weight=lock?1:ramp(phase,0,.145)*(1-ramp(phase,.862,1))
    const values=sample.map(read=>read(frame))
    const molecular={id,script,sequence,phase,weight,levels:values.map(v=>v.level),locked:!!lock}
    const islet=at==='islet'&&!o.hormone
    const hormone=islet?{organ:'pancreas' as const,activity:0,concentration:0}:o.hormone
    const medicine=o.medicine&&at==='sinusoid'?{...o.medicine,microscope:true}:o.medicine
    const focused=weight>.5
    const pick=focused&&Object.keys(stops).find(k=>k!=='molecule'&&p>=stops[k][0]&&p<stops[k][1])
    const cue=pick?labels[pick]:focused?script.title:o.cue
    const balance=o.exposure?.disposition
    const shares=focused&&balance?allocation(script,balance):undefined
    const description=focused?[script.explanation,script.evidence,values.map(v=>v.text).join(' · ')+'.',shares].filter(Boolean).join(' '):o.detail
    previous=frame
    return result={...o,hormone,medicine,cue,detail:description,molecular,inspection:lock?frame.view:o.inspection}
  }
  const guide=base.guide?(body:Body)=>locations(base.guide!(body),labels):undefined
  return {...locations(base,labels),guide,clips,timing:points,source,sample:detail,nativeSections:base.sections}
}

function linear(run:RecordedRun,shots:Shot[]){
  const timing:[number,number][]=[[0,run.start]]
  for(const shot of shots)timing.push([(shot.to-run.start)/(run.horizon-run.start),shot.to])
  return timing
}
