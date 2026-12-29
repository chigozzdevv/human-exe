import type { Direction, Shot } from './types.ts'
import recipe from '../../../data/parameters/caffeine-tour.json' with {type:'json'}
import type { CatalogEntry, Tour, TourSpec, ViewMap } from './experience.ts'
import { caffeine, parameters, validateHorizon } from '#simulation'
import { drink, input } from '../simulation/caffeine/model.ts'
import { profile, settings } from '../simulation/oral.ts'
import type { DirectedEvent } from './experience.ts'
import { caffeineRoute, coffeeCue, coffeeDetail, coffeeTransport, coffeePlace } from '../simulation/caffeine/transport.ts'
import { directedSites } from '../simulation/sites.ts'
import { structures } from '../simulation/molecular/solution.ts'
import { timeline } from './clock.ts'
import { tourCamera } from '../viewer/tour.ts'
import { explainTour } from '../assistant/tour.ts'

export function createTour(entry: CatalogEntry, spec: TourSpec, version:1|2|3|4=4) {
  const legacy=version===1,previous=version===2
  const formula=previous?profile.archive.version:version===3?profile.previousVersion:profile.version
  const tour = { ...recipe, ...spec } as unknown as Tour
  if (!tour.references.length || !tour.stages.length || Object.values(tour.signals).some(
    line=>line.length!==2 || line.some(item=>typeof item!=='string')
  )) throw Error('Incomplete tour for '+entry.id)
  if (tour.model !== 'caffeine') throw Error('Unsupported model for ' + entry.id)
  if (version<3)tour.signals=Object.fromEntries(Object.entries(tour.signals).filter(([name])=>
    legacy?['systemic','gut','removed','rate','plasma'].includes(name):!/^primary[A-Z]|^(myocardium|lungTissue|renalTissue|bowelTissue|spleenTissue|pelvic|bladderWall|gonadal|peripheral|venous)$/.test(name)))
  const reference=caffeine()
  const referencePeak = legacy ? reference.peak : (previous?profile.archive.peakSeconds:tour.peakSeconds)/60
  const revision = (source:string):DirectedEvent|undefined =>
    version!==4 ? undefined :
    source===reference.id ? createTour(entry,spec,1) :
    source.startsWith('caffeine.'+profile.archive.version+'.') ? createTour(entry,spec,2) :
    source.startsWith('caffeine.'+profile.previousVersion+'.') ? createTour(entry,spec,3) : undefined
  const views: ViewMap = Object.fromEntries(Object.entries(tour.views).map(([id, view]) =>
    [id, [view.label, view.caption]]))
  const emphasis=legacy?undefined:tour.emphasis
  function edit({ horizon, seconds, focus }: Direction, peak=referencePeak, record?:{id:string,source:string}) {
    validateHorizon(horizon)
    if (!Number.isInteger(seconds) || seconds < 10 || seconds > 120)
      throw RangeError('Choose 10–120 whole seconds for the film.')
    const returnEnd = Math.min(horizon, tour.returnMinutes)
    const times = {
      arrival:(input().serving.transitSeconds+1)/60,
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
    for (const { view, until, weight, chapter = view, extended } of stages) {
      if (extended && horizon <= tour.returnMinutes) continue
      if (!views[view] || !tour.chapters[chapter]) throw RangeError('Invalid stage ' + view)
      const to = previous&&view==='blood'?profile.archive.bloodMinutes:previous&&view==='gut'?profile.archive.gutMinutes:
        typeof until === 'number' ? until : times[until]
      const extra=extraWeights?(extraWeights[view]??0):view===focus?weight:0
      shots.push({ id:view, chapter, to, weight:weight+extra+(clearance?.extra[view]??0) })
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
      if (version === 4) return specimens ??= structures(tour.solutes, undefined, Object.values(directedSites))
    },
    solutes:version===4?tour.solutes:undefined,
    references: tour.references, signals: tour.signals, chapters: tour.chapters,
    focuses: tour.focuses, replayThrough: tour.replayThrough,
    revision, substance:tour.model, journey:{
      edit, arrivals:tour.arrivals, warm:legacy ? undefined : settings(input(undefined,formula)),
      sample:(frame:Parameters<typeof coffeeTransport>[0])=>coffeeTransport(frame,spec.liquid),
      route:caffeineRoute, cue:coffeeCue, place:coffeePlace, detail:coffeeDetail, substance:tour.model,
    },
    parameters, model: legacy ? caffeine : (half?:number,horizon?:number)=>drink(half,horizon,formula), referencePeak, direct, views, explain: explainTour(tour), ...tourCamera(tour),
  })
}
