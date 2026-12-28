import type { Places } from '../activity.ts'
import type { Timing } from '../measure.ts'

type Pair=[number,number]
type Intervals=Record<string,Pair>

type Span={start:number,end:number,extra:number}
export function slowMotion(timing:Timing,windows:Span[]) {
  let last=0,total=0
  for(const {start,end,extra} of windows){
    if(!(last<=start&&start<end&&end<=1&&extra>=0))throw Error('Invalid molecular interval')
    last=end
    total+=extra
  }
  if(!(total<1))throw Error('No time for the anatomical route')
  const retime=(t:number)=>windows.reduce((p,{start,end,extra})=>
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
