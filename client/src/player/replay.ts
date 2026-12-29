import { isolated,sampleKey } from '../simulation/molecular/solution.ts'
import type { Depiction } from '../simulation/activity.ts'
import type { Experience } from '#events'
import { hepaticShare, inflow, outflow, pulmonary, returning } from './transit.ts'
import type { Film, Body, Tracking } from './types.ts'

const details = new Map<string,[string,number,string,number]>([
  ['transformation',['liver',.263*hepaticShare,'liver',.75]],
  ['sinusoid',['liver',.13*hepaticShare,'liver',.78]],
  ['swallow',['body',0,'body',1]],
  ['recirculation',['liver',.739*hepaticShare,'liver',.957]],
  ['kidney',['liver',.73*hepaticShare,'end',.82]],
  ['filtration',['liver',.875,'end',.464]],
  ['reabsorption',['end',.054,'end',.51]],
  ['drainage',['end',.431,'end',.856]],
  ['absorption',['gut',0,'gut',1]],
  ['portal',['gut',.831,'blood',.2]],
  ['heart',['blood',.17,'blood',outflow+.042]],
  ['right-heart',['blood',inflow,'blood',pulmonary]],
  ['lungs',['blood',pulmonary,'blood',returning]],
  ['left-heart',['blood',returning,'blood',outflow]],
  ['carotid',['blood',outflow,'blood',1]],
  ['plasma',['brain',.29,'brain',.82]],
  ['arteriole',['brain',.27,'brain',.704]],
  ['capillary',['brain',.614,'brain',.969]],
  ['cerebral-return',['back',.8,'wide',.668]],
  ['gut-to-brain',['gut',0,'cell',.61]],
  ['heart-to-brain',['blood',inflow,'cell',.61]],
  ['barrier',['brain',.69,'cell',.61]],
  ['micrograph',['cell',.74,'receptor',.109]],
  ['binding',['cell',.8,'receptor',.83]],
])

export function guide(event:Experience,body?:Body){
  const depiction=event.depiction
  return body&&depiction?.guide?depiction.guide(body):depiction
}

export function recordedRange(depiction:Depiction|undefined,chapter:string,body?:Body) {
  const clips=depiction?.clips
  const guide=body&&depiction?.guide?depiction.guide(body):depiction
  const table=clips&&Object.hasOwn(clips,chapter)?clips:guide?.sections
  if(table&&Object.hasOwn(table,chapter))return table[chapter]
}

export function replayChapters(event:Experience,cut:Film,body?:Body){
  const ids=['run',...Object.keys(event.chapters),...Object.keys(guide(event,body)?.sections??{})]
  if(event.depiction?.clips)ids.push(...Object.keys(event.depiction.clips))
  if(event.journey)ids.push(...details.keys(),'stomach','blood')
  return [...new Set(ids)].filter(id=>!!replayRange(event,cut,id,body))
}

export function stops(event:Experience,cut:Film,body:Body) {
  if(event.journey)return cut.intervals.map(({id,start,end})=>({
    id,start,end,label:event.views[id]?.[0]??event.chapters[id]??id,
  }))
  const recording=guide(event,body)
  if(!recording)return []
  const chapters=new Set(Object.keys(recording.sections))
  for(const id of Object.keys(event.depiction?.clips??{}))if(/^molecule\d*$/.test(id))chapters.add(id)
  return [...chapters].flatMap(id=>{
    const range=replayRange(event,cut,id,body)
    const label=recording.places[id]
    return range&&range.end>range.start&&label?[{id,label,...range}]:[]
  }).sort((a,b)=>a.start-b.start||b.end-a.end)
}

export function replayRange(event:Experience,cut:Film,chapter:string,body?:Body,tracking?:Tracking) {
  if(tracking!==undefined){
    if(!body||tracking!=='to'&&tracking!=='through'||chapter==='run'||
      sampleKey(chapter,event.solutes)||isolated(chapter,event.specimens))return
    const shot=event.journey&&cut.intervals.find(s=>s.id===chapter)
    const range=shot??chapterRange(event,cut,chapter,body)
    if(!range)return
    return {start:0,end:tracking==='through'?range.end:range.start+(range.end-range.start)*.28}
  }
  return chapterRange(event,cut,chapter,body)
}

function chapterRange(event:Experience,cut:Film,chapter:string,body?:Body) {
  if(chapter==='run'||sampleKey(chapter,event.solutes)||isolated(chapter,event.specimens)) return {start:0,end:cut.seconds}
  const range=recordedRange(event.depiction,chapter,body)
  if(range) {
    const display=(t:number)=>(cut.retime?.(t)??t)*cut.seconds
    return {start:display(range[0]),end:display(range[1])}
  }
  const detail=event.journey && details.get(chapter)
  const shot=(id:string)=>cut.intervals.find(s=>s.id===id)
  if (detail) {
    const [a,t,b,u]=detail, first=shot(a), last=shot(b)
    if (!first || !last) return
    return { start:first.start+t*(first.end-first.start),end:last.start+u*(last.end-last.start) }
  }
  const first=shot(chapter)
  if (!first) return
  const last=shot(event.replayThrough[chapter])??first
  return {start:first.start,end:last.end}
}
