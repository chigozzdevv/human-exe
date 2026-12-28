import inputs from '../../../../data/parameters/delivery.json' with {type:'json'}
import type { Frame } from '#player'
import type { Field,RecordedRun } from '../types.ts'
import { inventory } from './amounts.ts'
import { productTrace } from './products.ts'
import { budget } from './balance.ts'
import { samplePair } from '../measure.ts'
import { secondsPerUnit,type Pathway,type Role } from './path.ts'

const clamp=(v:number)=>Math.min(1,Math.max(0,v))
export type Values=Partial<Record<Role,number|null>>
type Channel={role:Role,field:Field,low:number,high:number}

function channel(run:RecordedRun,role:Role,key:string):Channel {
  const field=Object.hasOwn(run.channels,key)&&run.channels[key]
  if(!field)throw Error('No '+role+' channel for '+run.track.title)
  let low=0,high=-Infinity
  for(const v of field.values)if(v!=null){
    low=Math.min(low,v)
    high=Math.max(high,v)
  }
  return {role,field,low,high}
}

function gradient(values:(number|null)[],time:number[],sign=1) {
  const rate=values.slice(1).map((v,i)=>{
    const a=values[i]
    return v==null||a==null?null:Math.max(0,sign*(v-a)/(time[i+1]-time[i]))
  })
  const max=rate.reduce<number>((high,v)=>Math.max(high,v??0),0)
  return rate.map(v=>v!=null&&max>0?v/max:null)
}
function firstPeak(values:(number|null)[]) {
  let high=-Infinity,index=0
  for(const [i,y] of values.entries())if(y!=null){
    if(high>0&&i>index&&y<high*.997)break
    if(y>high){index=i;high=y}
  }
  return index
}

export function trace(run:RecordedRun,s:Pathway,id:string,index:number) {
  const {time,start,clock,track}=run
  const unit=secondsPerUnit(run)
  const tag=s.release
  if(tag&&(!Object.hasOwn(inputs,tag)||tag!==id+'/'+index||clock!=='hours'))throw Error('Delivery mismatch '+id)
  const released=tag?inputs[tag as keyof typeof inputs]:undefined
  if(released&&(released.length!==time.length||released[0]!==0||
    released.some((n,i)=>!(n>=0&&n<=1)||i&&n<released[i-1])))throw Error('Invalid central input for '+id)
  const amounts=inventory(id+'/'+index,run)
  const balance=budget(tag,run,released)
  const product=productTrace(s,time.length)
  if(product&&(!balance||s.signals.product||s.vessels?.product))throw RangeError('Conflicting product signal '+id)
  const fields=Object.entries(s.signals).map(([role,key])=>channel(run,role as Role,key))
  const find=(role:Role)=>fields.find(f=>f.role===role)
  const primary=find('plasma')??find('arterial')??find('glucose')??fields[0]
  const peakSignal=s.process==='relative'?find('brain')!.field.values:primary.field.values
  const maximum=peakSignal.reduce((best:number,v,i)=>v!=null&&v>(peakSignal[best]??-Infinity)?i:best,0)
  const peak=time[s.process==='relative'?maximum:firstPeak(peakSignal)]
  const model=['Normalized illustration','Fixed model run','Model run','PK-Sim recording'].includes(track.kind)
  const depot=find('pending'),intake=find('input')
  const rate=released?gradient(released,time):intake&&model?gradient(intake.field.values,time):
    depot&&model?gradient(depot.field.values,time,-1):undefined
  const clearance=find('hepatic')
  const conversion=clearance&&model?gradient(clearance.field.values,time):undefined
  const switches=s.arms?.map(arm=>Object.entries(arm).map(([k,v])=>channel(run,k as Role,v)))
  const sample=(frame:Pick<Frame,'row'|'source'|'signal'>)=>{
    const {row,source}=frame
    const j=Math.min(row+1,time.length-1)
    const u=model&&row<j?(source-time[row])/(time[j]-time[row]):0
    const at:Values={},strength:Values={},labels:Partial<Record<Role,Field>>={}
    const choice=switches?.find(a=>a.some(v=>v.field.key===frame.signal))
    for(const {role,field,low,high} of choice??fields) {
      const v=samplePair(field.values[row],field.values[j],u)
      at[role]=v
      strength[role]=v==null?null:high===low?0:clamp((v-low)/(high-low))
      labels[role]=field
    }
    const release=released?samplePair(released[row],released[j],u):null
    const absorption=rate?.[row]??null
    const elapsed=(source-start)*unit
    const disposition=release==null?undefined:balance?.(row,j,u,release)
    const products=disposition&&product?.sample(row,j,u,disposition)
    const formation=conversion?.[row]??(products&&disposition?.central?disposition.rate:null)
    return {at,strength,labels,release,absorption,formation,elapsed,model,source,clock,disposition,products,amounts:amounts?.(row,j,u)}
  }
  return {peak,sample,released,converted:product?.signal}
}

export type Readout=ReturnType<ReturnType<typeof trace>['sample']>
