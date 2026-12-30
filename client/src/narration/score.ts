import type { Player } from '#player'
import { sceneAt } from '../player/place.ts'

function excerpt(text: string, limit: number) {
  const line = text.replace(/\s+/g, ' ').trim()
  if (line.length <= limit) return line
  const part = line.slice(0, limit - 1)
  const sentence = part.lastIndexOf('. ')
  return sentence > 50 ? part.slice(0, sentence + 1) : part.slice(0, part.lastIndexOf(' ')) + '…'
}

function sample(player: Player, film: number) {
  const { event } = player
  const frame = player.frameAt(film)
  const view = event.depiction?.sample(frame)
  const site = sceneAt(event, frame, view)
  const title = event.views[frame.view][0]
  const action = event.journey?.cue(frame) ?? view?.cue ?? title
  const cue = frame.view === frame.shot.chapter && site !== frame.view && !action.includes(title)
    ? title + ' · ' + action : action
  const detail = event.journey?.detail(frame) ?? view?.detail ?? event.views[frame.view][1]
  const molecular = (view?.molecular?.weight ?? 0) > .5 ||
    (site === frame.view && event.subject?.(frame).scale === 'Molecule')
  const key = site + '/' + cue.replace(/\d+([.,]\d+)?/g, '#')
  return { film, key, molecular, fact: { site, cue: excerpt(cue, 112), detail: excerpt(detail, 230), molecular } }
}

type Sample = ReturnType<typeof sample>

// Snap sentence boundaries to camera changes while leaving enough time to speak.
function boundaries(seconds: number, samples: Sample[]) {
  const count = Math.min(20, Math.round(seconds / 4))
  const width = seconds / count
  const cuts = samples.filter((s, i) => i && samples[i - 1].key !== s.key &&
    !(s.molecular && samples[i - 1].molecular && s.fact.site === samples[i - 1].fact.site))
  const ends: number[] = []
  for (let i = 1; i < count; i++) {
    const ideal = i * width
    const radius = Math.min(width * .28, width - 2.65, (8.95 - width) / 2)
    const earliest = Math.max(ideal - radius, (ends.at(-1) ?? 0) + 2.65)
    const nearest = cuts.filter(s => s.film >= earliest && s.film <= ideal + radius)
      .sort((a, b) => Math.abs(a.film - ideal) - Math.abs(b.film - ideal))[0]
    ends.push(nearest?.film ?? ideal)
  }
  return [...ends, seconds].map(end => +end.toFixed(3))
}

// Keep one site per sentence so separate vessel segments cannot become a single route.
function evidence(samples: Sample[]) {
  const sites = new Map<string, number>()
  samples.forEach(({ fact, molecular }, index) => {
    const centrality = Math.sin(Math.PI * index / samples.length)
    const weight = molecular ? 4 : 1 + centrality * .35
    sites.set(fact.site, (sites.get(fact.site) ?? 0) + weight)
  })
  const [site] = [...sites.entries()].sort((a, b) => b[1] - a[1])[0]
  const groups = new Map<string, Sample[]>()
  for (const sample of samples) {
    if (sample.fact.site !== site) continue
    const group = groups.get(sample.key)
    if (group) group.push(sample)
    else groups.set(sample.key, [sample])
  }
  return [...groups.values()]
    .sort((a, b) => b.length - a.length)
    .slice(0, 4).map(group => group[Math.floor(group.length / 2)])
    .sort((a, b) => a.film - b.film).map(s => s.fact)
}

// Preserve the route when the camera passes a site too quickly for a sentence.
function passage(samples: Sample[], from: Sample | undefined, to: Sample) {
  if (!from || from.fact.site === to.fact.site) return []
  const cues: string[] = []
  let site = from.fact.site
  for (const { film, fact } of samples) {
    if (film <= from.film || film >= to.film || fact.site === site) continue
    site = fact.site
    if (site !== from.fact.site && site !== to.fact.site && fact.cue !== cues.at(-1)) cues.push(fact.cue)
  }
  return cues.slice(-8)
}

export function score(player: Player, prompt: string) {
  const { event, cut: { seconds } } = player
  const { body, signal, run } = player.current()
  const { plan } = player.snapshot()
  const steps = Math.min(360, Math.max(120, seconds * 8))
  const samples = Array.from({ length: steps }, (_, i) => sample(player, +(seconds * i / steps).toFixed(3)))
  const ends = boundaries(seconds, samples)
  let previous: Sample | undefined
  const windows = ends.map((end, i) => {
    const start = ends[i - 1] ?? 0
    const frame = player.frameAt(end)
    const value = frame.values[signal]
    const interval = samples.filter(sample => sample.film >= start && sample.film < end)
    const scenes = evidence(interval)
    const here = interval.filter(s => s.fact.site === scenes[0].site)
    const via = passage(samples, previous, here[0])
    previous = here.at(-1)
    return {
      end, at: +frame.source.toPrecision(7), reading: value == null ? null : +value.toPrecision(5),
      scenes, ...(via.length ? { via } : {}),
    }
  })
  return {
    event: event.id, body, selection: event.selection ?? 0, focus: plan.focus ?? null,
    prompt: prompt.trim() || event.name, signal, unit: event.signals[signal][1],
    ending: sample(player, seconds).fact,
    clock: run.track ? run.clock : 'minutes', seconds, windows,
  }
}

export type Score = ReturnType<typeof score>
