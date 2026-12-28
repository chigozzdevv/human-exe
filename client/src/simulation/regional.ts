import type { Body } from '#player'
import { circuit,models } from './circulation.ts'
import { engine } from './engine.ts'
import { interval,samplePair } from './measure.ts'
import type { Samples } from './types.ts'

export interface Concentrations {
  levels:Float32Array
  products?:Float32Array
  gradient?:Float32Array
  productGradient?:Float32Array
  estimated?:boolean
  unavailable?:boolean
}

type HalfVolumes={mean:Float32Array,slope:Float32Array}
type Entry=string|readonly string[]
type Branch=typeof circuit[number]
type Response={table:Float64Array,duration:number}
const count=circuit.length,width=2*count
const responses=new Map<string,Response>()
const step=engine.regional_step()

function response(body:Body,entry?:Entry) {
  const names=typeof entry==='string'?[entry]:entry??[]
  const key=body+'/'+names.join('+')
  const previous=responses.get(key)
  if(previous)return previous
  const edges=entry?models[body].filter(e=>names.includes(e.from)):[{index:count,flow:1,from:''}]
  if(!edges.length||names.some(name=>!edges.some(e=>e.from===name)))throw Error('Unknown vascular entry '+key)
  const flow=edges.reduce((sum,e)=>sum+e.flow,0)
  const parts=edges.map(e=>{
    const pointer=engine.regional_response(Number(body==='male'),e.index)
    const size=engine.regional_length()
    if(!pointer||!size||size%width)throw Error('Invalid circulation response for '+key)
    return {samples:new Float64Array(engine.memory.buffer,pointer,size).slice(),weight:e.flow/flow}
  })
  const table=parts.length===1?parts[0].samples:new Float64Array(Math.max(...parts.map(p=>p.samples.length)))
  if(parts.length>1)for(const {samples,weight} of parts){
    for(let i=0;i<table.length;i++)table[i]+=weight*samples[i<samples.length?i:samples.length-width+i%width]
  }
  const result={table,duration:(table.length/width-1)*step}
  if(responses.size>=10)responses.delete(responses.keys().next().value!)
  responses.set(key,result)
  return result
}

function add(history:Response,start:number,end:number,amount:number,signal:Float64Array) {
  if(start>=history.duration||!amount||end<=start)return
  const {table,duration}=history
  const a=start/step,b=Math.min(end,duration)/step
  const lo=Math.floor(a)*width,hi=Math.min(Math.floor(b)*width,table.length-2*width)
  const x=a-lo/width,y=b-hi/width
  const rate=amount/(end-start)
  for(let i=0;i<width;i++){
    const left=table[lo+i]+x*(table[lo+i+width]-table[lo+i])
    const right=table[hi+i]+y*(table[hi+i+width]-table[hi+i])
    signal[i]+=rate*(right-left)
  }
}

function columns(a:Float64Array) {
  const mean=new Float32Array(count),slope=new Float32Array(count)
  for(let i=0;i<count;i++){
    const first=Math.max(0,a[i]),last=Math.max(0,a[i+count])
    mean[i]=(first+last)*.5
    slope[i]=(last-first)*.5
  }
  return {mean,slope}
}

export function field(parent:HalfVolumes,product?:HalfVolumes):Concentrations {
  return {levels:parent.mean,gradient:parent.slope,products:product?.mean,productGradient:product?.slope,estimated:true}
}

export function station(mean:number,slope:number,t:number){
  return mean+slope*Math.max(-1,Math.min(1,4*t-2))
}

export function local(source:Concentrations,index:number,t:number){
  const parent=station(source.levels[index],source.gradient?.[index]??0,t)
  const product=station(source.products?.[index]??0,source.productGradient?.[index]??0,t)
  return {parent,product}
}

export function series(times:number[],samples:Samples){
  if(times.length!==samples.length||!times.length||times.some((t,i)=>!Number.isFinite(t)||i&&t<=times[i-1])||
    samples.some(v=>v!=null&&(!Number.isFinite(v)||v<0)))throw RangeError('Invalid circulation history')
  function at(t:number){
    const i=interval(times,t)
    if(t<=times[i]||i===times.length-1)return samples[i]
    return samplePair(samples[i],samples[i+1],(t-times[i])/(times[i+1]-times[i]))
  }
  return {times,samples,at}
}

type History=ReturnType<typeof series>

// The observed curve constrains the volume mean while recent gains travel from the inlet.
export function distribute(body:Body,entry:Entry,trace:History,t:number,input?:History):HalfVolumes {
  const {times,samples}=trace
  const value=trace.at(t)??0
  const signal=new Float64Array(width).fill(value)
  if(!value||t<=times[0])return columns(signal)
  const basis=response(body,entry)
  const sinks=response(body)
  let until=t,current=value,delivery=input?.at(t)
  const horizon=Math.max(basis.duration,sinks.duration)
  for(let i=interval(times,t);i>=0&&t-until<horizon;i--){
    const start=times[i],previous=samples[i]
    if(previous==null)break
    if(start>=until)continue
    const prior=input?.at(start)
    const gain=Math.max(0,current-previous,delivery!=null&&prior!=null?delivery-prior:0)
    add(basis,t-until,t-start,gain,signal)
    add(sinks,t-until,t-start,current-previous-gain,signal)
    current=previous
    delivery=prior
    until=start
  }
  // Limit a sharp loss across all volumes together to keep both mass and positivity.
  const floor=Math.min(...signal)
  if(floor<0) {
    const k=value/(value-floor)
    for(let i=0;i<width;i++)signal[i]=value+k*(signal[i]-value)
  }
  return columns(signal)
}

// Known blood samples set boundaries, with upstream flow mixed at each unobserved junction.
export function boundaries(body:Body,anchor:(branch:Branch)=>History|undefined) {
  const edges=models[body]
  const inputs=edges.map(e=>edges.filter(p=>p.to===e.from))
  const sources=edges.map(anchor)
  type Path={source:History,delay:number,share:number}
  const paths=new Map<number,Path[]>()
  function upstream(e:Branch,visiting=new Set<number>()):Path[]{
    const cached=paths.get(e.index)
    if(cached)return cached
    if(visiting.has(e.index))throw Error('Missing concentration boundary at '+e.name)
    visiting.add(e.index)
    const fixed=sources[e.index]
    const parents=inputs[e.index]
    const total=parents.reduce((sum,p)=>sum+p.flow,0)
    const route=fixed?[{source:fixed,delay:0,share:1}]:parents.flatMap(p=>upstream(p,visiting)
      .map(v=>({source:v.source,delay:v.delay+p.transit,share:v.share*p.flow/total})))
    paths.set(e.index,route)
    visiting.delete(e.index)
    return route
  }
  const pathsByEdge=edges.map(e=>upstream(e))
  const outlets=edges.map(e=>{
    if(e.pool!=='bed'||sources[e.index])return
    const exit=edges.filter(p=>p.from===e.to)
    if(exit.length===1)return sources[exit[0].index]
  })
  return (time:number):HalfVolumes=>{
    const signal=new Float64Array(width)
    for(const {index,transit}of edges){
      const lag=sources[index]?0:transit
      for(const {source,delay,share}of pathsByEdge[index]){
        signal[index]+=share*(source.at(time-delay-lag*.25)??0)
        signal[index+count]+=share*(source.at(time-delay-lag*.75)??0)
      }
      const outlet=outlets[index]
      if(outlet)signal[index+count]=outlet.at(time)??0
    }
    return columns(signal)
  }
}
