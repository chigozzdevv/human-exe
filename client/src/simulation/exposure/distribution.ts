import type { Body } from '#player'
import { models } from '../circulation.ts'
import { boundaries,distribute,field,series,type Concentrations } from '../regional.ts'
import type { Field,RecordedRun } from '../types.ts'
import { secondsPerUnit,type Pathway,type Route } from './path.ts'
import type { Readout } from './signals.ts'

const starts:Partial<Record<Route,string[]>>={
  injection:['lAnkle'],patch:['lPalm'],infusion:['lPalm'],inhaled:['lAlveoli','rAlveoli'],buccal:['lDrain'],
}

function inlet(spec:Pathway){
  if(spec.areas.includes('duct'))return ['lConfluence']
  if(spec.route==='study'){
    if(spec.areas[0]==='lungs')return starts.inhaled!
    if(spec.areas[0]==='portal')return ['gut']
    if(spec.process==='ldl')return ['hepatic']
    return ['ra']
  }
  return starts[spec.route]??['gut']
}

export function arrival(body:Body,spec:Pathway){
  const circuit=models[body]
  const entry=inlet(spec)
  const first=new Map(entry.map(id=>[id,0]))
  for(let i=0;i<circuit.length;i++){
    let moved=false
    for(const {from,to,transit} of circuit) {
      const t=first.get(from)
      if(t==null||t+transit>=(first.get(to)??Infinity))continue
      first.set(to,t+transit)
      moved=true
    }
    if(!moved)break
  }
  return circuit.map(({from,transit})=>{
    const t=first.get(from)
    if(t==null)throw Error('Disconnected blood supply at '+from)
    return {t,transit}
  })
}

export function tracerChannels(v:Readout['labels'],second:boolean,selected:string){
  const main=second?v.second:v.plasma??v.arterial??v.glucose??v.lipid??v.amino
  const alternate=!v.second?[v.secondary,v.tertiary].find(f=>f?.key===selected):undefined
  const product=second?v.secondary:alternate??v.product??v.insulin??v.other
  return {main,product}
}

export function circulation(spec:Pathway,run:RecordedRun,released?:number[],products?:number[]) {
  const unit=secondsPerUnit(run),time=run.time.map(t=>(t-run.start)*unit)
  const route=inlet(spec)
  const cache=new Map<Field,ReturnType<typeof series>>()
  function signal(line:Field){
    if(!cache.has(line)){
      const low=line.values.reduce<number>((a,b)=>Math.min(a,b??0),0)
      const high=line.values.reduce<number>((a,b)=>Math.max(a,b??-Infinity),-Infinity)
      const range=high-low
      cache.set(line,series(time,line.values.map(v=>v==null?null:range>0?(v-low)/range:0)))
    }
    return cache.get(line)!
  }
  const releasedInput=released?series(time,released):undefined
  const inputs=new Map<Field,ReturnType<typeof series>>()
  function delivery(labels:Readout['labels'],second:boolean){
    if(!second&&releasedInput)return releasedInput
    const input=second?labels.otherInput:labels.input??labels.pending
    if(!input)return
    if(!inputs.has(input)) {
      const inputSignal=signal(input)
      inputs.set(input,input===labels.pending?
        series(time,inputSignal.samples.map(v=>v==null?null:1-v)):inputSignal)
    }
    return inputs.get(input)
  }
  function observed(sites?:Record<string,string>){
    if(!sites)return
    const rows=Object.entries(sites).map(([site,key])=>{
      const line=run.channels[key]
      if(!Object.hasOwn(run.channels,key)||!models.female.some(e=>e.from===site))
        throw Error('Invalid blood sample at '+site+' in '+run.track.title)
      return {site,line}
    })
    if(!rows.length||rows.some(r=>r.line.unit!==rows[0].line.unit))throw Error('Incompatible blood units')
    const max=Math.max(...rows.map(({line})=>line.values.reduce<number>((a,b)=>Math.max(a,b??0),0)))
    const data=new Map<Field,ReturnType<typeof series>>()
    const sources=new Map(rows.map(({site,line})=>{
      if(!data.has(line))data.set(line,series(time,line.values.map(v=>v==null?null:max?v/max:0)))
      return [site,data.get(line)!]
    }))
    const recorded=new Map<Body,ReturnType<typeof boundaries>>()
    return (body:Body,t:number)=>{
      if(!recorded.has(body))recorded.set(body,boundaries(body,e=>sources.get(e.from)))
      return recorded.get(body)!(t)
    }
  }
  const tracer=products?series(time,products):undefined
  const measured=observed(spec.vessels?.parent)
  const converted=observed(spec.vessels?.product)
  return (body:Body,d:Readout,second:boolean,selected:string):Concentrations=>{
    const v=d.labels
    const {main,product}=tracerChannels(v,second,selected)
    if(!main)return {levels:new Float32Array(models[body].length),unavailable:true}
    const t=d.model?(d.source-run.start)*unit:time[run.index(d.source)]
    const parent=measured?.(body,t)??distribute(body,route,signal(main),t,d.model?delivery(v,second):undefined)
    const origin=product===v.insulin?'splenic':product===v.other?route:'hepatic'
    const byproduct=converted?.(body,t)??(tracer?distribute(body,'hepatic',tracer,t):product?distribute(body,origin,signal(product),t):undefined)
    const state=field(parent,byproduct)
    if(signal(main).at(t)==null)state.unavailable=true
    return state
  }
}
