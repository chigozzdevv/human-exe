import { directed, find, library, resolve } from '#events'
import { recordedRange } from '../player/replay.ts'
import type { Body, Plan } from '#player'

export type Start = {
  event: string
  selection?: number
  seconds?: number
  minutes?: number
  focus?: string
  signal?: string
}

export function planFor(input: Start, body: Body): Plan {
  const { event, seconds = 30, minutes, focus, signal } = input
  const entry = library.get(event)
  if (!entry || !['female', 'male'].includes(body)) throw RangeError('Choose an available event and body.')
  if (!Number.isInteger(seconds) || seconds < 10 || seconds > 120) throw RangeError('Choose 10–120 whole seconds of film.')
  const definition = find(event)
  if (definition.kind === 'evidence') throw RangeError('This event has no playback.')
  if (definition.kind === 'directed') {
    const tour = directed(event)
    if (input.selection != null && input.selection !== 0) throw RangeError('Choose an available preparation.')
    if (focus != null && !tour.focuses.includes(focus)) throw RangeError('That focus is outside this run.')
    if (signal != null && !Object.hasOwn(tour.signals, signal)) throw RangeError('That measurement is unavailable.')
    const plan: Plan = { body, event, route: tour.route, halfLife: tour.parameters.default,
      horizon: minutes ?? tour.parameters.defaultMinutes, seconds, focus: focus ?? null, ...(signal ? { signal } : {}) }
    tour.direct(plan)
    return plan
  }
  if (minutes != null) throw RangeError('A recording keeps its own time range.')
  const selection = input.selection ?? definition.defaultRun ?? 0
  const track = entry.tracks[selection]
  if (!Number.isInteger(selection) || !track) throw RangeError('Choose an available preparation.')
  if (focus != null || signal != null) {
    const run = resolve(event, selection)
    if (focus != null && !recordedRange(run.depiction, focus, body)) throw RangeError('That focus is outside this run.')
    if (signal != null && !Object.hasOwn(run.signals, signal)) throw RangeError('That measurement is unavailable.')
  }
  return { body, event, route: entry.route, seconds, selection, horizon: track.time.at(-1)!,
    ...(focus ? { focus } : {}), ...(signal ? { signal } : {}) }
}
