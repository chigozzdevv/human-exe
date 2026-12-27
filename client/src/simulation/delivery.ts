import { fractionAt, interval, type Timing } from './measure.ts'
import { baseline, recordedBeat, restingOutput } from './vitals.ts'

type Values = readonly (number | null)[]

export function delivery(time:number[], rates:Values|undefined, breaths:Values|undefined, output:Values|undefined, timing?:Timing, speed=1) {
  const nodes=timing?Array.from(new Set([...time,...timing.map(point=>point[1])])).sort((a,b)=>a-b):time
  const map=(t:number)=>timing?30*fractionAt(t,timing):speed*(t-time[0])
  const clock=nodes.map(map)
  const accumulate=(values:Values|undefined,base:number,pauses=false)=>{
    if(values&&(values.length!==time.length||values.some(x=>x==null||!Number.isFinite(x)||x<0||(!pauses&&x===0))))
      throw Error('Incomplete delivery rate')
    const rate=nodes.map(t=>{
      if(!values)return base
      const i=interval(time,t)
      if(t===time[i])return values[i]!
      return values[i]!+(values[i+1]!-values[i]!)*(t-time[i])/(time[i+1]-time[i])
    })
    const total=new Float64Array(nodes.length)
    for(let j=1;j<nodes.length;j++)total[j]=total[j-1]+(clock[j]-clock[j-1])*(rate[j]+rate[j-1])/120
    return (i:number,t:number,x:number)=>{
      const value=t===nodes[i]?rate[i]:rate[i]+(rate[i+1]-rate[i])*(t-nodes[i])/(nodes[i+1]-nodes[i])
      return {value,amount:total[i]+(x-clock[i])*(rate[i]+value)/120}
    }
  }
  const pulse=accumulate(rates,baseline.pulse)
  const ventilation=accumulate(breaths,baseline.breaths,true)
  const perfusion=output&&accumulate(output,0)
  return (t:number)=>{
    if(!(t>=time[0]&&t<=time[time.length-1]))throw RangeError('Outside circulation recording')
    const x=map(t),i=interval(nodes,t)
    const h=pulse(i,t,x),b=ventilation(i,t,x),q=perfusion?.(i,t,x)
    const heart=recordedBeat(h.amount%1,h.value,q?q.value*1000/60:undefined)
    return {heart,breaths:b.value,phase:b.amount%1,seconds:q?q.amount*1000/restingOutput:h.amount*60/baseline.pulse}
  }
}
