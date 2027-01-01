import { directed, find, library, resolve } from '#events'
import type { Body } from '#player'
import { operations } from '../src/assistant/intent.ts'
import { planFor } from '../src/assistant/plan.ts'
import { recordedRange, replayChapters } from '../src/player/replay.ts'
import { anatomy } from '../src/viewer/atlas/request.ts'

function catalog(body: Body) {
  const routes: { focus: string[], chapters: string[] }[] = []
  const events = Object.fromEntries([...library].map(([id, entry]) => {
    const spec = find(id)
    const runs = entry.tracks.map((track, selection) => {
      const event = resolve(id, selection)
      const plan = planFor({ event: id, selection }, body)
      const chapters = replayChapters(event, event.direct(plan), body)
      const focus = spec.kind === 'directed' ? directed(id).focuses :
        chapters.filter(key => event.depiction?.timing && recordedRange(event.depiction, key, body))
      const path = { focus, chapters }
      let index = routes.findIndex(r => r.focus.join() === focus.join() && r.chapters.join() === chapters.join())
      if (index < 0) index = routes.push(path) - 1
      const signals = Object.fromEntries(Object.entries(event.signals).map(([key, [label]]) => [key, label]))
      const substance = event.journey?.substance ?? entry.substance ??
        Object.values(event.solutes ?? {}).find(solute => solute === id)
      return { path: index, signals, ...(substance ? { substance } : {}), ...(entry.tracks.length > 1 ? { name: track.title } : {}) }
    })
    return [id, {
      name: entry.name, route: entry.route, category: entry.category, subcategory: entry.subcategory,
      aliases: [...new Set([...entry.aliases, ...(entry.substance ? [entry.substance] : [])])].filter(alias => alias !== id),
      ...(spec.kind === 'directed' ? { minutes: directed(id).parameters.defaultMinutes } : {}),
      ...(spec.kind === 'recorded' && spec.defaultRun ? { default: spec.defaultRun } : {}),
      runs,
    }]
  }))
  return { events, routes, anatomy: anatomy(body) }
}

export function intentCatalog() {
  return { operations, female: catalog('female'), male: catalog('male') }
}
