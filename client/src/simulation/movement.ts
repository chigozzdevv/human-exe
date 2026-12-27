import type { PhysiologyProfile } from './physiology.ts'
import { interval } from './measure.ts'

const ramp=(q:number)=>{
  const u=Math.min(1,Math.max(0,q))
  return u*u*(3-2*u)
}

function support(angle:number,effort:number) {
  const lift=Math.sin(angle)
  const bend=Math.max(0,lift)**2
  const drive=Math.max(0,-Math.cos(angle))
  const activation=effort*(.15+.85*drive)
  return {activation,knee:effort*bend*.617,hip:-effort*bend*(.281-.066*Math.cos(angle))}
}

export function stepping(profile:PhysiologyProfile) {
  const {time,series}=profile
  const load=series.work.values
  const duration=time.at(-1)!
  if(load.some(x=>x==null||x<0||x>1))throw RangeError('Invalid work level')
  const edges=load.flatMap((value,i)=>i&&value===load[i-1]?[]:[time[i]])
  const at=edges.map(t=>Math.min(1,Math.sqrt(load[interval(time,t)]!/.36)))
  const beats=[0]
  const speed=at.map(u=>u===0?0:.51+.39*u)
  const span=30/duration
  for(let i=1;i<edges.length;i++)beats.push(beats[i-1]+(edges[i]-edges[i-1])*span*speed[i-1])
  return (seconds:number)=>{
    if(!Number.isFinite(seconds)||seconds<0||seconds>duration)throw RangeError('Outside movement recording')
    const i=interval(edges,seconds)
    const dt=(seconds-edges[i])*span
    const phase=(beats[i]+dt*speed[i])*Math.PI*2
    const next=edges[i+1]??duration
    let effort=at[i]
    if(effort) {
      effort+=((at[i-1]??0)-effort)*(1-ramp(dt/.26))
      if(!at[i+1])effort*=ramp((next-seconds)*span/.21)
    }
    return {l:support(phase,effort),r:support(phase+Math.PI,effort),phase,effort}
  }
}

export type Stride=ReturnType<ReturnType<typeof stepping>>
