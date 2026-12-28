import inventories from '../../../../data/parameters/amounts.json' with {type:'json'}
import type { RecordedRun } from '../types.ts'

interface Compartment {
  site:string
  amount:number
  strength:number
  rate:number
  change:number
}
export interface Amounts {
  unit:string
  total:number
  species:{name:string,tissues:Compartment[],amount:number}[]
  contents:Compartment[]
  losses:Compartment[]
}
export const sumAmounts=(bins:Compartment[])=>bins.reduce((n,b)=>n+b.amount,0)

export function inventory(tag:string,run:RecordedRun){
  if(!Object.hasOwn(inventories,tag))return
  const {unit,species,tissues,contents,losses,time,clock,rows}=inventories[tag as keyof typeof inventories]
  const width=species.length*tissues.length+contents.length+losses.length
  if(clock!==run.clock||time.length!==run.time.length||rows.length!==time.length||
      time.some((t,i)=>Math.abs(t-run.time[i])>1e-7))throw RangeError('Inventory clock mismatch '+tag)
  const total=rows[0].reduce((a,b)=>a+b,0)
  const peak=Array<number>(width).fill(0)
  const maxRate=Array<number>(width).fill(0)
  const rate=(i:number,k:number)=>(rows[i+1][k]-rows[i][k])/(time[i+1]-time[i])
  for(const [i,row] of rows.entries()){
    if(row.length!==width||Math.abs(row.reduce((a,b)=>a+b,0)-total)>1e-6)throw RangeError('Unbalanced inventory '+tag)
    for(const [k,value] of row.entries()){
      if(!Number.isFinite(value)||value<0)throw RangeError('Invalid amount '+tag)
      peak[k]=Math.max(peak[k],value)
      if(i)maxRate[k]=Math.max(maxRate[k],Math.abs(rate(i-1,k)))
    }
  }
  return (i:number,j:number,t:number):Amounts=>{
    const weight=Math.min(1,Math.max(0,t))
    let index=0
    function read(site:string){
      const k=index++
      const amount=rows[i][k]+(rows[j][k]-rows[i][k])*weight
      const speed=i===j?0:rate(i,k)
      return {site,amount,strength:peak[k]?amount/peak[k]:0,rate:speed,change:maxRate[k]?speed/maxRate[k]:0}
    }
    const pools=species.map(name=>{
      const regions=tissues.map(read)
      return {name,tissues:regions,amount:sumAmounts(regions)}
    })
    return {unit,total,species:pools,contents:contents.map(read),losses:losses.map(read)}
  }
}
