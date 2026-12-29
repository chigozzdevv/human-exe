import { definitions, recordings } from '#data'
import { recording, type RecordedRun } from '#simulation'
import { rhythm } from '../simulation/rhythm.ts'
import { exposure } from '../simulation/exposure/index.ts'
import { pharmacology } from '../simulation/medicine/index.ts'
import { digest } from '../simulation/food/index.ts'
import { nutrition } from '../simulation/nutrition.ts'
import { thoracic } from '../simulation/activity.ts'
import { anatomy } from '../viewer/anatomy.ts'
import { bindingSite } from '../simulation/sites.ts'
import { neuralBinding } from '../simulation/molecular/cortex.ts'
import { extend,magnify } from '../simulation/molecular/program.ts'
import { register } from './catalog.ts'
import { compartments,structures } from '../simulation/molecular/solution.ts'
import { timeline } from './clock.ts'
import { createTour } from './tour.ts'
import type { Cue, Entry, Experience, ViewMap } from './experience.ts'
import type { Direction,Shot } from './types.ts'
import { recordedRange } from './replay.ts'
import { slowMotion } from '../simulation/molecular/timing.ts'
export type * from './experience.ts'

export const { library, find } = register(definitions, recordings)
const tours = new Map<string, ReturnType<typeof createTour>>()
for (const entry of library.values()) {
  const definition = find(entry.id)
  if (definition.kind === 'directed') tours.set(entry.id, createTour(entry, definition))
}

export function directed(id: string) {
  const tour = tours.get(id)
  if (!tour) throw RangeError('Missing directed presentation for ' + id)
  return tour
}

export const workloads = Array.from(tours.values()).map(t=>t.journey.warm).filter(v=>v!=null)

export function tourFor(term: string) {
  return Array.from(tours.values()).find(tour => tour.aliases.some(alias=>term===alias||term.startsWith(alias+' ')))
}

export function initialRun() {
  for (const entry of library.values()) {
    if (!entry.tracks.length || find(entry.id).kind!=='recorded') continue
    const event = resolve(entry.id)
    return { event, plan: { body:'female' as const, event:event.id, route:event.route, seconds:30,
      selection:event.selection,horizon:entry.tracks[event.selection??0].time.at(-1)! } }
  }
  const event = tours.values().next().value
  if (!event) throw RangeError('No available events')
  return { event, plan: { body:'female' as const, event:event.id, route:event.route, seconds:30,
    horizon:event.parameters.defaultMinutes,halfLife:event.parameters.default } }
}

export function terms(entry: Entry): string[] {
  const definition = find(entry.id)
  const options = definition.kind === 'recorded' ? definition : undefined
  return [entry.id, entry.name, ...entry.aliases, ...(entry.substance ? [entry.substance] : []),
    ...Object.keys(options?.preparations ?? {}), ...Object.keys(options?.signals ?? {})]
}

function boundary(run: RecordedRun, cue?: Cue) {
  if (!cue || (cue.scenario && cue.scenario !== run.track.scenario)) return
  const field = run.fields.find(f => f.name === cue.signal && (!cue.unit || f.unit === cue.unit))
  if (!field) throw RangeError('Missing chapter signal ' + cue.signal)
  const { values } = field
  const index = cue.rule === 'after-positive'
    ? values.findLastIndex(v => v != null && v > 0) + 1
    : values.indexOf(values.reduce<number>((a, b) => b == null ? a : Math.max(a, b), -Infinity))
  if (index > 0 && index < run.time.length - 1) return { id: cue.id, title: cue.title, at: run.time[index] }
}

function edit(entry: Entry, run: RecordedRun, chapter: ReturnType<typeof boundary>) {
  const { track, horizon, start } = run
  const views: ViewMap = { run: [track.title, entry.limit] }
  const chapters: Record<string, string> = { run: 'Full run' }
  const shots: Shot[] = []
  const replayThrough: Record<string, string> = {}
  if (chapter && chapter.at > start && chapter.at < horizon) {
    const { id, title, at } = chapter
    shots.push({ id: 'run', chapter: 'run', weight: at - start, to: at })
    shots.push({ id, chapter: id, weight: horizon - at, to: horizon })
    views[id] = [title, entry.limit]
    chapters[id] = title
    replayThrough.run = id
  } else shots.push({ id: 'run', chapter: 'run', weight: 1, to: horizon })
  return { views, chapters, shots, replayThrough }
}

export function resolve(id: string, selection?: number): Experience {
  const entry = library.get(id)
  if (!entry) throw RangeError('Unavailable run')
  const definition = find(id)
  selection ??= definition.kind==='recorded'?definition.defaultRun??0:0
  if (!Number.isInteger(selection) || !entry.tracks[selection]) throw RangeError('Unavailable run')
  if (definition.kind === 'directed') {
    const tour=directed(id)
    const primary=definition.previousPrimary
    if (!primary) return tour
    return { ...tour, revision:source=>source.startsWith('track-')
      ? recorded(entry,selection,{kind:'recorded',primary,recording:definition.recording})
      : tour.revision(source) }
  }
  if (definition.kind !== 'recorded') throw RangeError('Unavailable run')
  return recorded(entry,selection,definition)
}

function emphasis(scene:Experience['depiction'],{body,focus}:Direction) {
  if(focus==null)return
  const range=recordedRange(scene,focus,body)
  if(!scene?.timing||!range)throw RangeError('That focus is outside this run.')
  const [start,end]=range,width=end-start
  const extra=Math.min(.226,2.18*width)
  const enter=start+.16*width,leave=end-.16*width
  return slowMotion(scene.timing,[],[
    {start,end:enter,extra:.08*extra},
    {start:enter,end:leave,extra:.84*extra},
    {start:leave,end,extra:.08*extra},
  ])
}

function recorded(entry:Entry,selection:number,definition:import('./experience.ts').Playback,prior=false):Experience {
  const {id}=entry
  const { primary, chapter, scene } = definition
  const track = entry.tracks[selection]
  const run = recording(track)
  const name = typeof primary === 'string' ? primary : primary[selection]
  const molecular=Array.isArray(definition.molecular)?definition.molecular[selection]:definition.molecular
  const route=Array.isArray(definition.pathway)?definition.pathway[selection]:definition.pathway
  const site=bindingSite(route?.binding??definition.binding)
  const brain=prior?undefined:site?.cortical
  const adjusted=route&&molecular?extend(route,molecular):route
  const path=adjusted&&brain&&!adjusted.areas.includes('barrier')?
    {...adjusted,areas:adjusted.areas.flatMap(site=>site==='binding'?['barrier' as const,site]:[site])}:adjusted
  const initialSignal = path?.primary??(track.groups.findIndex(group => group.name === name) + '-0')
  if(!Object.hasOwn(run.channels,initialSignal)) throw RangeError('Unknown primary signal for '+id)
  const { views, chapters, shots, replayThrough } = edit(entry, run, boundary(run, chapter))
  const base=definition.rhythm?rhythm(run,definition.rhythm,definition.binding,definition.poses)
    :path?exposure(run,path,id,selection,entry.name,definition.binding,molecular)
    :definition.transport ? pharmacology(run,definition.recording!,id,entry.name,definition.transport,definition.binding,molecular,!!brain)
    : definition.model==='meal'?digest(definition.portions![selection])
    : scene?.type==='digestion'?nutrition(run,definition.recording!,id,selection)
    : scene?.type==='thorax'?thoracic(run,definition.recording!,id,selection,definition.binding):undefined
  const depiction=base&&molecular?magnify(base,run,molecular,shots,brain,!!site?.membrane):base&&brain?neuralBinding(base,brain):base
  if(depiction) for(const [key,label] of Object.entries(depiction.places)) views[key]=[label,entry.limit]
  const signals = Object.fromEntries(run.fields.map(f => [f.key, [f.label, f.unit] as const]))
  const fields=Array.isArray(definition.solutes)?definition.solutes[selection]??undefined:definition.solutes
  const solutes=compartments(fields,depiction?.regional)
  return {
    previous:molecular||brain?()=>recorded(entry,selection,{...definition,molecular:undefined},!molecular):undefined,
    ...anatomy(run, scene), depiction, id, selection, regions: definition.regions, track, entry, route: entry.route, references: ['female', 'male'],
    specimens:structures(solutes,molecular,[site?.id,...Object.values(definition.poses??{})]),
    name: entry.name, signals, solutes, initialSignal, model: () => run,
    views, chapters, replayThrough,
    direct(direction) {
      const {seconds}=direction
      if (!Number.isInteger(seconds) || seconds < 10 || seconds > 120) throw RangeError('Invalid film length')
      const focus=emphasis(depiction,direction)
      const timing=focus?.points??depiction?.timing
      const layout=timing?timing.slice(1).map(([fraction,to],i)=>({
        ...shots.find(s=>s.to>=to)!,weight:fraction-timing[i][0],to,
      })):shots
      const cut = timeline(layout, seconds, run.start)
      const exact = new Map(run.time.map(t => [cut.seek(t), t]))
      return { ...cut, ...focus?{retime:focus.retime}:{}, frame(film: number) {
        const frame = cut.frame(film)
        frame.minutes = exact.get(film) ?? frame.minutes
        return frame
      } }
    },
  }
}
