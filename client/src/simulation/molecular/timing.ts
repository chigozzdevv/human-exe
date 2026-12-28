import type { Places } from '../activity.ts'
import type { Timing } from '../measure.ts'

type Pair=[number,number]
type Intervals=Record<string,Pair>

export function slowMotion(timing:Timing,window:Pair,extra:number) {
  const [low,high]=window
  if(!(low>=0&&low<high&&high<=1&&extra>=0&&extra<1))throw Error('Invalid molecular interval')
  const span=high-low
  const retime=(t:number)=>t+extra*(Math.min(1,Math.max(0,(t-low)/span))-t)
  const keys=Array.from(new Set([...timing.map(k=>k[0]),low,high])).sort((a,b)=>a-b)
  const points:Timing=keys.flatMap((p,i)=>{
    if(i>0&&p-keys[i-1]<1e-10&&!timing.some(k=>k[0]===p))return []
    if(i+1<keys.length&&keys[i+1]-p<1e-10&&!timing.some(k=>k[0]===p))return []
    const index=timing.findIndex(k=>k[0]>=p)
    const [end,b]=timing[index]
    if(end===p)return [[retime(p),b]]
    const [start,a]=timing[index-1]
    return [[retime(p),a+(b-a)*(p-start)/(end-start)]]
  })
  const intervals=(table:Intervals):Intervals=>Object.fromEntries(Object.entries(table).map(([id,[a,b]])=>[id,[retime(a),retime(b)]]))
  function locations(guide:Places,add:Record<string,string>) {
    return {places:{...guide.places,...add},sections:intervals(guide.sections)}
  }
  return {retime,points,intervals,locations}
}
