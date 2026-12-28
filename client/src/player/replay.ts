import { isolated,sampleKey } from '../simulation/molecular/solution.ts'
import type { Experience } from '#events'
import { hepaticShare, inflow, outflow, pulmonary, returning } from './transit.ts'
import type { Film, Body } from './types.ts'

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

export function replayChapters(event:Experience,cut:Film,body?:Body){
  const ids=['run',...Object.keys(event.chapters),...Object.keys(guide(event,body)?.sections??{})]
  if(event.depiction?.clips)ids.push(...Object.keys(event.depiction.clips))
  if(event.journey)ids.push(...details.keys(),'stomach','blood')
  return [...new Set(ids)].filter(id=>!!replayRange(event,cut,id,body))
}

export function replayRange(event:Experience,cut:Film,chapter:string,body?:Body) {
  if(chapter==='run'||sampleKey(chapter,event.solutes)||isolated(chapter,event.specimens)) return {start:0,end:cut.seconds}
  const clips=event.depiction?.clips
  const sections=clips&&Object.hasOwn(clips,chapter)?clips:guide(event,body)?.sections
  if(sections && Object.hasOwn(sections,chapter)) {
    const [start,end]=sections[chapter]
    return {start:start*cut.seconds,end:end*cut.seconds}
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
