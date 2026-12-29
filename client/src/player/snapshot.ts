import { comparison as paired,matchesField } from '../simulation/molecular/solution.ts'
import { destinations,replayRange } from './replay.ts'
import type { Experience } from '#events'
import type { Run } from '#simulation'
import { revision } from '../simulation/revision.ts'
import type { Bookmark, Film, Plan, SavedPosition, Snapshot } from './types.ts'

export function persistence(event: Experience, plan: Plan, run: Run, cut: Film, edition?:string) {
  const original=run.track?'track-'+revision(run.track):run.id
  const source=edition?original+'-'+edition:event.depiction?.source?original+'-2-'+event.depiction.source.slice(0,16):original
  const { body, horizon, seconds } = plan
  const inputs: Plan = { body, event: event.id, route: event.route, horizon, seconds,
    selection: event.selection ?? 0, focus: plan.focus ?? null, halfLife: run.halfLife ?? null }
  function encode({ body, signal, pose, view, chart, clip, comparison, film, rate }: Bookmark): SavedPosition {
    return { body, signal, pose, view, chart, clip, film, rate, comparison: comparison?.halfLife ?? null }
  }
  function decode(value: SavedPosition): Bookmark {
    const { body, signal, pose, view, chart, clip, film, rate, comparison } = value
    const { yaw, pitch, zoom, panX = 0, panY = 0 } = pose
    const range = clip && typeof clip.chapter==='string' && replayRange(event,cut,clip.chapter,body,clip.tracking,clip.end)
    if (!event.references.includes(body) || typeof signal !== 'string' || !Object.hasOwn(event.signals, signal) ||
        (view !== null && (typeof view !== 'string' || !Object.hasOwn(event.views, view) ||
          event.depiction?.guide && !Object.hasOwn(event.depiction.guide(body).places,view))) ||
        (pose.atomic!==undefined&&(pose.atomic!==true||!view)) ||
        typeof chart !== 'boolean' || (!event.subject && !event.depiction && !chart) ||
        ![yaw, pitch, zoom, panX, panY, film].every(Number.isFinite) || Math.abs(pitch) > 1.18 ||
        Math.abs(panX) > 2 || Math.abs(panY) > 2 || zoom < 0.5 || zoom > 35 ||
        film < 0 || film > cut.seconds || ![0.5, 1, 2].includes(rate) ||
        (comparison !== null && (event.track || ![3, 8].includes(comparison))) ||
        (clip?.field!==undefined&&(clip.deposit!==undefined||!matchesField(clip.chapter,clip.field,event.solutes))) ||
        (clip?.deposit!==undefined&&(typeof clip.chapter!=='string'||!paired(clip.chapter,clip.deposit,event.specimens))) ||
        (clip !== null && (!range || clip.end !== range.end || film < range.start || film > range.end)))
      throw RangeError('Invalid saved position')
    return { body, signal, pose: Object.freeze({ yaw, pitch, zoom, ...pose.atomic?{atomic:true}:{}, ...(panX || panY ? { panX, panY } : {}) }), view, chart, film, rate, run,
      clip: clip && Object.freeze({ chapter: clip.chapter, end: clip.end, ...clip.deposit?{deposit:clip.deposit}:{},
        ...clip.field?{field:clip.field}:{},...clip.tracking?{tracking:clip.tracking}:{} }),
      comparison: comparison == null || event.track ? null : event.model(comparison, horizon) }
  }
  function upgrade(saved:Snapshot,prior:Experience) {
    const before=prior.direct(plan)
    const old=persistence(prior,plan,run,before).load(saved)
    function convert(position:Bookmark) {
      const {clip,body}=position
      let film=cut.seek(before.frame(position.film).minutes)
      if(!clip)return {...position,film}
      let range
      if(clip.tracking){
        const target=before.frame(clip.end).minutes
        const distance=(visit:{end:number})=>Math.abs(cut.frame(visit.end).minutes-target)
        const closest=destinations(event,cut,clip.chapter,body,clip.tracking).sort((a,b)=>distance(a)-distance(b))[0]
        if(closest){
          range={start:0,end:closest.end}
          if(position.film===clip.end)film=closest.end
        }
      }else range=replayRange(event,cut,clip.chapter,body)
      if(!range)throw RangeError('Recording no longer includes this chapter')
      film=Math.max(range.start,Math.min(range.end,film))
      return {...position,film,clip:Object.freeze({...clip,end:range.end})}
    }
    return {position:convert(old.position),mark:old.mark&&convert(old.mark)}
  }
  return {
    save(state: Bookmark, mark: Bookmark | null): Snapshot {
      return { version: 1, source, plan: inputs, position: encode(state), mark: mark && encode(mark) }
    },
    load(saved: Snapshot):{position:Bookmark,mark:Bookmark|null} {
      if(saved.source!==source&&event.previous)return upgrade(saved,event.previous())
      const linear=source!==original && saved.source===original && !!event.depiction?.timing
      if (saved.version !== 1 || (!linear && saved.source !== source) ||
          (Object.keys(inputs) as (keyof Plan)[]).some(k => saved.plan[k] !== inputs[k]))
        throw RangeError('Run or source has changed')
      const resume=(value:SavedPosition)=>{
        const restored=decode(value)
        if(linear) {
          const start=run.start??0
          restored.film=cut.seek(start+restored.film/seconds*(horizon-start))
        }
        return restored
      }
      return { position: resume(saved.position), mark: saved.mark === null ? null : resume(saved.mark) }
    },
  }
}
