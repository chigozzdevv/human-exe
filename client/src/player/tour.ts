import type { Direction, Shot } from './types.ts'
import type { CatalogEntry, DirectedEvent, TourSpec, ViewMap } from './experience.ts'
import { drinkJourney, type Revision } from '../simulation/drink/journey.ts'
import { structures } from '../simulation/molecular/solution.ts'
import { timeline } from './clock.ts'
import { tourCamera } from '../viewer/tour.ts'
import { explainTour } from '../assistant/tour.ts'

export function createTour(entry: CatalogEntry, spec: TourSpec, version: Revision = 4) {
  const legacy = version === 1
  const adapter = drinkJourney(spec, version)
  const { tour, parameters, referencePeak, validateHorizon, model, journey } = adapter
  if (!tour.references.length || !tour.stages.length || Object.values(tour.signals).some(
    line=>line.length!==2 || line.some(item=>typeof item!=='string')
  )) throw Error('Incomplete tour for '+entry.id)
  function revision(source: string): DirectedEvent | undefined {
    const prior = adapter.revision(source)
    if (prior) return createTour(entry, spec, prior)
  }
  const views: ViewMap = Object.fromEntries(Object.entries(tour.views).map(([id, view]) =>
    [id, [view.label, view.caption]]))
  const emphasis=legacy?undefined:tour.emphasis
  function edit({ horizon, seconds, focus }: Direction, peak=referencePeak, record?:{id:string,source:string}) {
    validateHorizon(horizon)
    if (!Number.isInteger(seconds) || seconds < 10 || seconds > 120)
      throw RangeError('Choose 10–120 whole seconds for the film.')
    const returnEnd = Math.min(horizon, tour.returnMinutes)
    const times = {
      arrival: adapter.arrival,
      peak,
      returnStart: peak + (returnEnd - peak) / 4,
      returnEnd,
      finish: horizon - Math.min(tour.closingMinutes, (horizon - tour.returnMinutes) / 4),
      end: horizon,
    }
    const shots: Shot[] = []
    const stages=legacy && tour.archive ? tour.archive : tour.stages
    const original=record&&record.source===record.id
    const focusEdit=!original&&focus&&emphasis&&Object.hasOwn(emphasis,focus)?emphasis[focus]:undefined
    const prior=record&&focusEdit&&record.source===record.id+'-'+focusEdit.revision
    const clearance=version===4&&horizon>tour.returnMinutes&&!original&&!prior?tour.clearance:undefined
    const edition=[focusEdit?.revision,clearance?.revision].filter(Boolean).join('-')||undefined
    const extraWeights=focusEdit?.extra
    for (const { view, until, weight, chapter = view, extended, easeOut } of stages) {
      if (extended && horizon <= tour.returnMinutes) continue
      if (!views[view] || !tour.chapters[chapter]) throw RangeError('Invalid stage ' + view)
      const to = adapter.timing[view] ?? (typeof until === 'number' ? until : times[until])
      const extra=extraWeights?(extraWeights[view]??0):view===focus?weight:0
      shots.push({ id:view, chapter, to, weight:weight+extra+(clearance?.extra[view]??0),
        ...(version===4 && easeOut ? { easeOut } : {}) })
    }
    if (focus != null && !tour.focuses.includes(focus)) throw RangeError('Unknown focus.')
    if (focus != null && !shots.some(s => s.id === focus))
      throw RangeError('Liver focus needs a window longer than two hours.')
    return {cut:timeline(shots,seconds),edition}
  }
  const direct=(options:Direction,peak?:number)=>edit(options,peak).cut
  let specimens: ReturnType<typeof structures> | undefined
  return Object.freeze({
    id: entry.id, name: tour.title, aliases: entry.aliases, route: entry.route,
    get specimens() {
      if (version === 4) return specimens ??= structures(tour.solutes, undefined, Object.values(journey.sites))
    },
    solutes:version===4?tour.solutes:undefined,
    references: tour.references, signals: tour.signals, chapters: tour.chapters,
    focuses: tour.focuses, replayThrough: tour.replayThrough,
    revision, substance: journey.substance, journey: { ...journey, edit },
    parameters, model, referencePeak, direct, views, explain: explainTour(tour), ...tourCamera(tour),
  })
}
