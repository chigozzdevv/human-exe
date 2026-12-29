import type { Places } from '../activity.ts'
import type { Timing } from '../measure.ts'

type Pair=[number,number]
type Intervals=Record<string,Pair>

// A molecular interval must fit between the host lens settling and the start of its return.
export function registeredWindow(site:string,requested?:Pair,cortical=false):Pair{
  requested??=cortical?[.65,.792]:site==='sinusoid'?[.49,.585]:site==='tubule'?[.59,.694]:[.402,.795]
  const [start,end]=requested
  if(!(start>0&&start<end&&end<1))throw RangeError('Molecular focus outside '+site)
  const limits:Record<string,Pair>={
    plasma:[.619,.752],absorption:[.364,.691],channel:[.329,.814],
    binding:start<.45?[.433,.57]:[.478,.818],
  }
  const span=limits[site]
  if(!span)return requested
  const [left,right]=span
  const width=Math.min(end-start,right-left)
  const from=Math.max(left,Math.min(start,right-width))
  return [from,from+width]
}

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
export function bindingFocus(host:Pair|undefined,overlap?:Span,embedded?:'artery'|'kidney'){
  if(!host)return
  const [a,b]=host
  const at=(f:number)=>a+f*(b-a)
  if(embedded==='artery')return {start:at(.889),end:at(1)}
  if(embedded==='kidney')return {start:at(.29),end:at(.474)}
  const following=overlap&&overlap.start>at(.45)
  const left=overlap&&!following?overlap.end:at(.271)
  const right=following?overlap.start:at(.913)
  if(right<=left)throw RangeError('No time for the binding site')
  const position=following?.74:1
  const phase=(p:number)=>Math.max(0,Math.min(1,p>right&&following?
    position+(1-position)*(p-right)/(b-right):position*(p-left)/(right-left)))
  const time=(u:number)=>left+u*(right-left)/position
  return {start:time(.465),end:time(.643),phase}
}

type Focus={start:number,end:number}
export function slowMotion(timing:Timing,anchors:Span[],extra:Window[]=[],focus?:Focus) {
  const windows=anchors.flatMap(approach).concat(extra.map(w=>({...w}))).sort((a,b)=>a.start-b.start)
  let last=0,total=0
  for(const {start,end,extra} of windows){
    if(!(last<=start&&start<end&&end<=1&&extra>=0))throw Error('Invalid molecular interval')
    last=end
    total+=extra
  }
  if(focus){
    const {start,end}=focus
    const span=end-start
    const length=windows.reduce((s,w)=>s+w.extra*Math.max(0,Math.min(end,w.end)-Math.max(start,w.start))/(w.end-w.start),span*(1-total))
    const reserve=.032-length
    if(reserve>0){
      const share=windows.filter(w=>w.start>=end||w.end<=start)
      const available=share.reduce((s,w)=>s+w.extra,0)
      const transfer=Math.min(available*.15,reserve)
      for(const w of share)if(available)w.extra*=1-transfer/available
      const added=(reserve-transfer)/(1-span)
      windows.push({...focus,extra:transfer+added})
      total+=added
    }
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
    const stops=guide.stops?.map(({id,from,to,arrival})=>({
      id,from:retime(from),to:retime(to),arrival:arrival===undefined?undefined:retime(arrival),
    }))
    return {places:{...guide.places,...add},sections:intervals(guide.sections),stops}
  }
  return {retime,points,intervals,locations}
}
