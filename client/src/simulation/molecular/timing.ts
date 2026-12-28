import type { Places } from '../activity.ts'
import type { Timing } from '../measure.ts'

type Pair=[number,number]
type Intervals=Record<string,Pair>

export const entry=.293,departure=.154
type Window={start:number,end:number,extra:number}
type Span={start:number,end:number,extra:number,host:Pair,cortical?:string}
function approach({start,end,host,extra,cortical}:Span){
  const [left,right]=host
  const width=right-left
  if(cortical)return [
    {start:start-width*entry,end:start,extra:.097},
    {start,end,extra:extra*.87},
    {start:end,end:end+width*departure,extra:.044},
  ]
  const inTime=Math.min(extra*.124,.023)*Math.min(1,(start-left)/(.22*width))
  const outTime=Math.min(extra*.094,.018)*Math.min(1,(right-end)/(.163*width))
  return [
    {start:Math.max(left,start-width*.247),end:start,extra:inTime},
    {start,end,extra:extra-inTime-outTime},
    {start:end,end:Math.min(right,end+width*.206),extra:outTime},
  ]
}
export function slowMotion(timing:Timing,anchors:Span[],extra:Window[]=[]) {
  const windows=anchors.flatMap(approach).concat(extra).sort((a,b)=>a.start-b.start)
  let last=0,total=0
  for(const {start,end,extra} of windows){
    if(!(last<=start&&start<end&&end<=1&&extra>=0))throw Error('Invalid molecular interval')
    last=end
    total+=extra
  }
  if(!(total<1))throw Error('No time for the anatomical route')
  const retime=(t:number)=>t===1?1:windows.reduce((p,{start,end,extra})=>
    p+extra*Math.min(1,Math.max(0,(t-start)/(end-start))),t*(1-total))
  const borders=windows.flatMap(({start,end})=>[start,end])
  const keys=Array.from(new Set([...timing.map(k=>k[0]),...borders])).sort((a,b)=>a-b)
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
