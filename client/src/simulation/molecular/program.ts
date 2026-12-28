import type { Body,Frame,Shot } from '#player'
import type { Pathway,Role } from '../exposure/path.ts'
import { names,type Site } from '../itinerary.ts'
import type { Depiction,Observation } from '../activity.ts'
import type { RecordedRun } from '../types.ts'
import { revision } from '../revision.ts'
import { compartment,compound,protein,residue,scene,type CorticalTarget,type Scene } from './library.ts'
import { allocation } from './partition.ts'
import { cortex,neuralInterval } from './cortex.ts'
import { slowMotion,entry,departure,bindingFocus,registeredWindow } from './timing.ts'
import { term } from './terms.ts'
import { difference,firstMolecule,fragments,presentation,sequenceSpan,splitPhase } from './changes.ts'

interface Action {
  scene:string
  readings:string[]
}
interface Anchor extends Action {
  at:string
  occurrence?:number
  before?:Site
  after?:Site
  via?:Site[]
  onward?:Site[]
  next?:Action[]
  window?:[number,number]
  duration?:number
}
export interface Selection extends Anchor { then?:Anchor[],turnover?:string,amountLimits?:Record<string,string> }
export interface Specimen { id:string,script:Scene }
interface Perspective {phase:number,local:boolean}
export interface Molecular extends Specimen {
  chapter:string
  stage:string
  protein:string
  nearby?:{chapter:string,protein:string}
  sequence:Specimen[]
  phase:number
  camera:number
  local:boolean
  host:string
  transit:number
  hostZoom:number
  overlap?:Specimen & Perspective & {weight:number}
  weight:number
  levels:(number|null)[]
  readings:string[]
  locked:boolean
  nativePhase?:number
  free?:string
  pair?:number
  change?:string
}

export function extend(path:Pathway,selection:Selection):Pathway {
  const areas=path.areas.slice()
  for(const {at,before,after,via,onward} of [selection,...selection.then??[]]){
    if(!after&&!before)continue
    if(before&&after)throw RangeError('Ambiguous molecular stop '+at)
    const index=areas.indexOf((before??after)!)
    const stops=[...via??[],at as Site,...onward??[]]
    if(index===-1||new Set(stops).size!==stops.length||stops.some(site=>!Object.hasOwn(names,site)||areas.includes(site)))throw RangeError('Invalid molecular stop '+at)
    areas.splice(index+(before?0:1),0,...stops)
  }
  const result={...path,areas}
  if(selection.turnover)result.turnover=selection.turnover
  if(selection.amountLimits)result.amountLimits=selection.amountLimits
  return result
}

function ramp(x:number,start:number,end:number){
  const t=Math.max(0,Math.min(1,(x-start)/(end-start)))
  return t*t*(3-2*t)
}
type Reading=(frame:Frame,state:Observation)=>{text:string,level:number|null,key?:string}
function reading(run:RecordedRun,key:string):Reading {
  if(key.startsWith('circulating.')||key.startsWith('branch.')){
    const route=key.slice(key.indexOf('.')+1)
    return (_,state)=>{
      const sample=state.exposure?.products?.rows.find(r=>r.route===route)
      if(!sample)throw RangeError('Missing product pool '+route)
      if(key.startsWith('branch.')){
        const text=route+' · '+Number((100*sample.fraction).toFixed(3))+'% of the available input allocated to this route so far'
        return {level:sample.fraction,text}
      }
      const text=sample.name+' · '+Number((100*sample.central).toFixed(3))+'% of the available input in the central pool, modeled in parent equivalents'
      return {level:sample.level,text}
    }
  }
  if(key.startsWith('vascular.')){
    const channel=key.slice(9)
    const product=channel.startsWith('met.')
    const region=channel.replace(/^met\./,'')
    const site=region==='venous'?'vein':region==='arterial'?'artery':region
    if(!Object.hasOwn(names,site))throw RangeError('Unknown circulation region '+region)
    return (_,state)=>{
      const blood=state.medicine
      const value=blood?.at[channel]
      if(!blood||product&&!blood.product||value==null||!Number.isFinite(blood.strength[channel]))throw RangeError('Missing vascular measurement '+region)
      const label=site===region?names[site as Site]+' vessels':names[site as Site]
      const text=label+' · '+(product?blood.product:blood.label)+' '+Number(value.toPrecision(4))+' '+blood.unit
      return {level:blood.strength[channel],text,key:'region.'+channel}
    }
  }
  if(key==='selected'||key.startsWith('pool.')){
    const fields=new Map(run.fields.map(f=>[f.key,reading(run,f.key)]))
    const role=key.slice(5) as Role
    return (frame,state)=>{
      const name=key==='selected'?frame.signal:state.exposure?.labels[role]?.key
      if(!name||!fields.has(name))throw RangeError('Unavailable molecular signal '+key)
      return fields.get(name)!(frame,state)
    }
  }
  if(!Object.hasOwn(run.channels,key))throw RangeError('Unknown molecular reading '+run.track.title+' / '+key)
  const field=run.channels[key]
  let low=0,high=0
  for(const v of field.values)if(v!=null){low=Math.min(low,v);high=Math.max(high,v)}
  return (f:Frame)=>{
    const value=f.values[key]
    const level=value==null?null:high>low?(value-low)/(high-low):0
    const text=field.label+' '+(value==null?'unavailable':Number(value.toPrecision(4))+' '+field.unit)
    return {level,text,key}
  }
}

export function hostZoom(progress:number,{start,end,host:[a,b],stages,at}:{start:number,end:number,host:[number,number],stages:Specimen[],at:string}) {
  const span=(end-start)/stages.length
  const left=Math.max(a,start-.19*(b-a)),right=Math.min(b,end+.149*(b-a))
  const arrival=ramp(progress,left,start+.128*span)
  const departure=ramp(progress,end-.126*span,right)
  const zoom=at==='binding'||at==='carrier'?1:at==='sinusoid'||at==='barrier'?1.56:at==='plasma'?2.1:4.8
  return zoom**(arrival*(1-departure))
}

export function transition(stages:Specimen[],cursor:number,locked=false,host?:string) {
  const n=stages.length
  const i=Math.min(n-1,Math.floor(cursor))
  const phase=cursor-i
  const {id,script}=stages[i]
  const fluid=host==='plasma'&&script.environment==='plasma'
  const weight=locked?1:fluid?ramp(cursor,.092,.146)*(1-ramp(cursor,n-.092,n-.049)):
    ramp(cursor,.009,.08)*(1-ramp(cursor,n-.075,n-.006))
  if(locked||n===1)return {id,script,weight,phase,camera:phase,local:false}
  const paired=(a:number,b:number)=>stages[a]?.script.comparison!=null&&stages[a].script.comparison===stages[b]?.script.comparison
  const cameraAt=(j:number)=>{
    if(paired(j,j+1))return (cursor-j)*.5
    if(paired(j-1,j))return (1+cursor-j)*.5
    return Math.max(j===0?0:.042,Math.min(j===n-1?1:.966,cursor-j))
  }
  const beside=(k:number)=>{
    const other=stages[cursor-k<.5?k-1:k+1]
    return stages[k].script.environment===other?.script.environment&&stages[k].script.vicinity===other?.script.vicinity
  }
  const j=phase<.09?i-1:phase>.91?i+1:-1
  const camera=cameraAt(i)
  const overlap=stages[j]?{...stages[j],phase:cameraAt(j),local:beside(j),weight:.5*(1-ramp(Math.min(phase,1-phase),0,.09))}:undefined
  return {id,script,weight,phase,camera,local:beside(i),overlap}
}

const tissues=[
  ['kidney','tubule','glomerulus','carrier'],['brain','barrier','neuron','micrograph','contact'],
  ['gut','absorption','lacteal'],['stomach','gland'],['pancreas','islet'],['liver','sinusoid'],
  ['muscle','fibre','motor'],['lungs','airway','alveolus'],['adrenal','medulla'],['skin','sweat'],
  ['artery','pressure'],['infusion','plasma','leukocyte','lipoprotein'],
]

export function magnify(base:Depiction,run:RecordedRun,selection:Selection,shots:Shot[],target?:CorticalTarget,embedded=false):Depiction {
  const anchors=[selection,...selection.then??[]]
  const stops=new Map<string,{group:number,position:number,interval:[number,number]}>()
  const labels:Record<string,string>={}
  const comparisons=new Map<string,{index:number,description:string}>()
  const terms:Record<string,string>=Object.create(null)
  const native=new Set(Object.values(base.places).map(term))
  function indexTerms(place:string,keys:string[]){
    for(const name of keys){
      const key=term(name)
      if(!native.has(key))terms[key]??=place
    }
  }
  const windows=anchors.map((anchor,group)=>{
    const {at}=anchor
    const host=base.sections[at]
    if(!host)throw Error('Missing molecular anchor for '+run.track.title+' / '+at)
    const stages=[anchor,...anchor.next??[]].map(({scene:id,readings})=>{
      const script=scene(id)
      const structure=protein(script.structure)
      const molecules=script.compounds?.map(compound)??[]
      const sample=readings.map(key=>reading(run,key))
      if(!sample.length)throw Error('No molecular readings for '+id)
      const marker=residue(structure,script.omitLigand)
      const location=marker?'The highlighted residue is '+marker.label+', a structural landmark.':undefined
      return {id,script,sample,molecules,structure,marker,location,stage:'',protein:'',changes:[] as string[],digest:[structure.sha256,...molecules.map(m=>m.sha256)]}
    })
    const cortical=stages[0].script.cortical
    if(cortical&&at!=='barrier')throw Error('Missing cortical entry at '+at)
    const window=registeredWindow(at,anchor.window??(cortical?[.65,.792]:at==='sinusoid'?[.49,.585]:at==='tubule'?[.59,.694]:[.402,.795]))
    const [start,end]=window.map(t=>host[0]+t*(host[1]-host[0]))
    const extra=anchor.duration??(anchors.length===1?.196:.32/anchors.length)
    const absolute=(n:number)=>start+(end-start)*n/stages.length
    function stop(key:string,label:string,a:number,b:number,position=(a+b)*.5){
      let n=1,tag=key
      while(stops.has(tag))tag=key+(++n)
      if(Object.hasOwn(base.places,tag))throw Error('Duplicate molecular location '+tag)
      labels[tag]=label
      stops.set(tag,{group,position,interval:[absolute(a),absolute(b)]})
      return tag
    }
    const chapter=stop('molecule',group?'Molecular detail · '+(cortical?stages[0].script.section:base.places[at]):'Molecular detail',0,stages.length,.372)
    for(const [index,{script,molecules,structure,marker,changes}] of stages.entries()){
      const context=compartment(script)
      if(context){
        const tag=stop('organelle',context.title,index+.078,index+.213,index+.092)
        indexTerms(tag,[context.title,script.section,...context.aliases])
      }
      const key=stop('protein',script.title,index+.16,index+.484)
      stages[index].protein=key
      const stage=stages.length===1?chapter:stop('stage',script.title+' · Sequence',index+.045,index+.955,index+.372)
      stages[index].stage=stage
      indexTerms(stage,[script.title,...script.aliases??[]])
      indexTerms(key,[structure.id,structure.name,structure.name.replace(/^Human /,'')])
      if(!structure.link)indexTerms(key,['PDB '+structure.id])
      if(marker)indexTerms(key,[marker.label,marker.label.split(' ')[0]])
      const split=script.mode==='cleavage'
      const period=sequenceSpan/(split?4:molecules.length)
      if(split){
        const [parent,first,second]=molecules
        const label=parent.name+' → '+first.name+' + '+second.name
        const midpoint=index+firstMolecule+1.5*period
        const tag=stop('change',label,midpoint-period,midpoint+period,midpoint)
        const {element,products}=fragments(script.compounds!)
        const description='The highlighted C–'+element+' bond splits during hydrolysis. Water supplies the extra oxygen. The two products illustrate the resulting fragments.'
        changes.push(tag)
        comparisons.set(tag,{index:0,description})
        indexTerms(tag,['bond change','bond changes','before and after','reaction center','reaction centre','compare molecules',
          'both '+products,'products','both products','cleavage','hydrolysis',parent.name+' products',parent.name+' cleavage'])
      }
      for(const [i,m] of molecules.entries()){
        const slot=split&&i?i+1:i
        const name=i?(split||script.mode==='conversion'?'product':'partner'):'substrate'
        const compound=stop(name,m.name,index+firstMolecule+slot*period,index+firstMolecule+(slot+1)*period)
        indexTerms(compound,[m.name,script.compounds![i],...m.aliases??[],'free '+m.name,m.name+' molecule'])
        if(split&&i){
          const product=m.name.replace(/^(?:[αβ]-)?[LD]-/,'')
          const ordinal=i===1?'first ':'second '
          indexTerms(compound,[ordinal+product,ordinal+m.name,ordinal+'product'])
          if(!script.compounds!.includes(product.toLowerCase()))indexTerms(compound,[product])
        }
        if(i>0&&script.mode==='conversion'){
          const left=molecules[i-1].name
          const center=index+firstMolecule+i*period
          const tag=stop('change',left+' → '+m.name,center-period*.77,center+period*.77,center)
          const delta=difference(script.compounds![i-1],script.compounds![i])
          changes.push(tag)
          comparisons.set(tag,{index:i-1,description:delta.description})
          const tags=script.comparisons?.[i-1]??[]
          indexTerms(tag,[...tags,...tags.map(s=>s+' comparison'),'bond change','bond changes','before and after','reaction center','reaction centre','compare molecules',
            left+' to '+m.name,'compare '+left+' and '+m.name,...(script.aliases??[]).filter(s=>!script.comparisons?.some(list=>list.includes(s))).map(s=>s+' comparison')])
        }
      }
    }
    return {at,start,end,extra,host,chapter,stages,cortical}
  })
  function nearest(o:Observation){
    const site=o.inspection??o.medicine?.site??o.visit?.site
    const group=site&&tissues.find(row=>row.includes(site))
    const same=windows.filter(slot=>site?site===slot.at:o.progress>=slot.host[0]&&o.progress<slot.host[1])
    const nearby=same.length?same:group?windows.filter(slot=>group.includes(slot.at)):[]
    if(!nearby.length)return
    const distance=(slot:typeof windows[number])=>Math.max(0,slot.start-o.progress,o.progress-slot.end)
    const best=nearby.reduce((a,b)=>distance(a)<=distance(b)?a:b)
    return {chapter:best.chapter,protein:best.stages[0].protein}
  }
  const stages=windows.flatMap(w=>w.stages)
  const sequence=stages.map(({id,script})=>({id,script}))
  const timing=base.timing??linear(run,shots)
  const passage=target?neuralInterval(base):undefined
  const focus=bindingFocus(base.sections.binding,windows.find(w=>w.at==='binding'),
    embedded?base.sections.pressure?'artery':'kidney':undefined)
  const {intervals,points,locations,retime}=slowMotion(timing,windows,passage?[passage.window]:[],focus)
  const clips=intervals({...base.clips,...Object.fromEntries(Array.from(stops,([key,item])=>[key,item.interval]))})
  const source='mol-'+revision([base.source,selection,points,stages.map(s=>s.digest)])
  let previous:Frame|undefined,result:Observation
  function detail(frame:Frame):Observation {
    if(previous===frame)return result
    const lock=frame.inspecting?stops.get(frame.view):undefined
    const o=base.sample(lock?{...frame,view:windows[lock.group].at}:frame)
    const w=windows[lock?.group??Math.max(0,windows.findLastIndex(slot=>slot.host[0]<=o.progress))]
    const {at,start,end,chapter}=w
    const p=frame.inspecting?-1:(o.progress-start)/(end-start)
    const cursor=lock?.position??Math.min(1,Math.max(0,p))*w.stages.length
    const movement=transition(w.stages,cursor,!!lock,at)
    const {script,weight}=movement
    const stage=w.stages[Math.min(w.stages.length-1,Math.floor(cursor))]
    const values=stage.sample.map(read=>read(frame,o))
    const split=script.mode==='cleavage'
    const slot=Math.floor(splitPhase(movement.camera))
    const pose=split?{index:0,both:slot===1}:stage.changes.length?presentation(movement.camera,stage.molecules.length):undefined
    const change=pose?stage.changes[pose.index]:undefined
    const comparison=lock?comparisons.get(frame.view):pose?.both&&change?comparisons.get(change):undefined
    const progress=(movement.camera-firstMolecule)/sequenceSpan
    const free=!comparison&&script.compounds&&progress>=0&&progress<1?
      script.compounds[split?Math.max(0,slot-1):Math.floor(progress*script.compounds.length)]:undefined
    const molecular={...movement,host:at,transit:Math.min(1,Math.max(0,p)),hostZoom:frame.inspecting?1:hostZoom(o.progress,w),chapter,stage:stage.stage,protein:stage.protein,nearby:weight>.5?undefined:nearest(o),sequence,free,pair:comparison?.index,change,
      readings:values.flatMap(v=>v.key?[v.key]:[]),levels:values.map(v=>v.level),locked:!!lock,nativePhase:frame.inspecting?undefined:focus?.phase?.(o.progress)}
    const islet=at==='islet'&&!o.hormone
    const hormone=islet?{organ:'pancreas' as const,activity:0,concentration:0}:o.hormone
    const focused=weight>.5
    const pick=focused&&(comparison?change:lock?frame.view!==chapter&&frame.view:Object.keys(labels).find(key=>{
      if(key.startsWith('molecule')||key.startsWith('stage')||comparisons.has(key))return false
      if(key.startsWith('organelle')&&movement.camera>=.16)return false
      const [a,b]=stops.get(key)!.interval
      return o.progress>=a&&o.progress<b
    }))
    const cue=pick&&!pick.startsWith('stage')?labels[pick]:focused?script.title:o.cue
    const balance=o.exposure?.disposition
    const shares=focused&&balance?allocation(script,balance):undefined
    const landmark=movement.camera>.18&&movement.camera<(script.compounds?.length?.483:.75)?stage.location:undefined
    const environment=movement.camera<.163?compartment(script):undefined
    const description=focused?[environment?.text,comparison?.description,script.explanation,script.evidence,landmark,values.map(v=>v.text).join(' · ')+'.',shares].filter(Boolean).join(' '):o.detail
    previous=frame
    return result={...o,hormone,cue,detail:description,molecular,inspection:lock?frame.view:o.inspection}
  }
  const guide=base.guide?(body:Body)=>({...locations(base.guide!(body),labels),terms}):undefined
  const depiction={...base,...locations(base,labels),guide,terms,clips,timing:points,source,sample:detail,nativeSections:base.sections}
  if(passage&&target)return cortex(depiction,target,passage.from,passage.start,passage.end,passage.end,retime)
  const neural=windows.find(w=>w.cortical)
  if(!neural?.cortical)return depiction
  const {cortical,host,start,end}=neural
  const span=host[1]-host[0]
  return cortex(depiction,cortical,start-span*entry,start,end,end+span*departure,retime)
}

function linear(run:RecordedRun,shots:Shot[]){
  const timing:[number,number][]=[[0,run.start]]
  for(const shot of shots)timing.push([(shot.to-run.start)/(run.horizon-run.start),shot.to])
  return timing
}
