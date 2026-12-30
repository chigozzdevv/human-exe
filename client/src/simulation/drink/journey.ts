import type { Frame } from '#player'
import type { Tour, TourSpec } from '../../player/experience.ts'
import { profile, settings } from '../oral.ts'
import { drinkFor } from './model.ts'
import { drinkCue, drinkDetail, drinkFocus, drinkPlace, drinkReference, drinkRoute, drinkTransport } from './transport.ts'

export type Revision = 1 | 2 | 3 | 4

export function drinkJourney(spec: TourSpec, version: Revision) {
  const { chemistry, recipe, legacy, input, parameters, drink, validateHorizon } = drinkFor(spec)
  const { substance, product, sites } = chemistry
  const previous = version === 2
  const formula = previous ? profile.archive.version : version === 3 ? profile.previousVersion : profile.version
  const tour = { ...recipe, ...spec } as unknown as Tour
  if (version < 3) {
    tour.signals = Object.fromEntries(Object.entries(tour.signals).filter(([name]) =>
      version === 1 ? ['systemic','gut','removed','rate','plasma'].includes(name) :
        !/^primary[A-Z]|^(myocardium|lungTissue|renalTissue|bowelTissue|spleenTissue|pelvic|bladderWall|gonadal|peripheral|venous)$/.test(name)))
  }

  function revision(source: string) {
    if (version !== 4) return
    if (source === legacy().id) return 1
    if (source.startsWith(substance + '.' + profile.archive.version + '.')) return 2
    if (source.startsWith(substance + '.' + profile.previousVersion + '.')) return 3
  }

  const args = input(undefined, formula)
  const referencePeak = version === 1 ? legacy().peak : (previous ? profile.archive.peakSeconds : tour.peakSeconds) / 60
  const timing: Record<string, number> = previous ? { blood: profile.archive.bloodMinutes, gut: profile.archive.gutMinutes } : {}
  return {
    tour, parameters, referencePeak, revision, validateHorizon, timing,
    arrival: (args.serving.transitSeconds + 1) / 60,
    model: version === 1 ? legacy : (half?: number, horizon?: number) => drink(half, horizon, formula),
    journey: {
      substance, product, sites, arrivals: tour.arrivals, warm: version === 1 ? undefined : settings(args),
      sample: (frame: Frame) => drinkTransport(frame, spec.liquid),
      route: drinkRoute.bind(null, chemistry), cue: drinkCue, place: drinkPlace, detail: drinkDetail,
      reference: drinkReference, focus: drinkFocus,
    },
  }
}
