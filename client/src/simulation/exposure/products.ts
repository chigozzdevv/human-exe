import branches from '../../../../data/parameters/molecular/branches.json' with {type:'json'}
import output from '../../../../data/parameters/turnover.json' with {type:'json'}
import type { Balance } from './balance.ts'
import type { Pathway } from './path.ts'

type Pool={name:string}&({direct:boolean}|{volumeL:number,clearanceLMin:number})
interface Product {
  name:string
  route:string
  fraction:number
  forming:number
  central:number
  peripheral:number
  removed:number
  level:number
}
export interface Turnover {
  rows:Product[]
  central:number
  forming:number
  peripheral:number
  unchanged:number
  removed:number
  strength:number
  elimination:number
  limits:string
  method:string
}

const sum=(values:number[])=>values.reduce((a,b)=>a+b,0)
const percent=(n:number)=>Number((100*n).toFixed(2))+'%'
export function productTrace(spec:Pathway,length:number){
  const {turnover:key,release:tag}=spec
  if(!key)return
  if(!tag||!Object.hasOwn(output,tag)||!Object.hasOwn(branches,key))throw RangeError('Missing product balance '+key)
  const {model,rows}=output[tag as keyof typeof output]
  const {shares,pools,method,limits}=branches[key as keyof typeof branches]
  if(model!==key||Object.keys(rows).length!==Object.keys(pools).length)throw RangeError('Unexpected turnover '+tag)
  const total=sum(Object.values(shares))
  const central=Array<number>(length).fill(0)
  const elimination=Array<number>(length).fill(0)
  const routes=Object.entries(shares).map(([route,weight])=>{
    const pool:Pool=pools[route as keyof typeof pools]
    const samples:number[][]=rows[route as keyof typeof rows]
    if(!pool||!samples||samples.length!==length)throw RangeError('Unpaired branch '+route)
    const direct='direct' in pool
    if(direct&&!pool.direct)throw RangeError('Invalid direct clearance '+route)
    let peak=0
    for(const [i,row] of samples.entries()){
      if(row.length!==3||row.some(v=>!(v>=0&&v<=1))||i&&row[2]<samples[i-1][2])throw RangeError('Invalid branch '+route)
      central[i]+=row[1]
      peak=Math.max(peak,row[1])
      if(!direct)elimination[i]+=row[1]*pool.clearanceLMin/pool.volumeL
    }
    return {route,name:pool.name,ratio:weight/total,samples,direct,peak}
  })
  const peak=Math.max(...central)
  const maximum=Math.max(...elimination)
  if(!peak||!maximum)throw RangeError('Missing product signal '+tag)
  function sample(i:number,j:number,u:number,balance:Balance):Turnover{
    const at=(values:number[])=>values[i]+(values[j]-values[i])*u
    let unchanged=0,forming=0,peripheral=0,removed=0
    const rows=routes.map(({route,name,ratio,samples,direct,peak})=>{
      const fraction=balance.cleared*ratio
      const read=(k:number)=>samples[i][k]+(samples[j][k]-samples[i][k])*u
      const delay=read(0),pool=read(1),lost=direct?fraction:read(2)
      const other=fraction-delay-pool-lost
      if(other< -1e-8)throw RangeError('Negative product balance '+route)
      forming+=delay
      peripheral+=Math.max(0,other)
      if(direct)unchanged+=lost
      else removed+=lost
      return {route,name,fraction,forming:delay,central:pool,removed:lost,peripheral:Math.max(0,other),level:peak?pool/peak:0}
    })
    return {rows,forming,unchanged,removed,central:at(central),peripheral,method,limits,
      strength:at(central)/peak,elimination:at(elimination)/maximum}
  }
  return {sample,signal:central.map(v=>v/peak)}
}

export function productSummary(p:Turnover){
  return 'Of the available parent input, '+percent(p.forming)+' is in delayed formation, '+percent(p.central)+
    ' is in the central product pools and '+percent(p.peripheral)+' is in peripheral product pools. '+
    percent(p.removed)+' has left as products and '+percent(p.unchanged)+' as unchanged parent. These are parent-equivalent shares from a combined model.'
}
export function productBreakdown(p:Turnover){
  return p.rows.map(r=>r.name+' '+percent(r.fraction)+' ('+percent(r.removed)+' removed)').join(' · ')+
    '. Each percentage is relative to the available parent input. Removed material is included in each branch total. '+p.limits
}
