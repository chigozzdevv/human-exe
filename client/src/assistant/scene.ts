import type { Body, Player } from '#player'
import type { Experience } from '#events'
import { guide, replayChapters } from '../player/replay.ts'
import { sceneAt } from '../player/place.ts'
import type { Operation } from './intent.ts'
import { tissues } from './location.ts'
import { showsRedCells } from './orientation.ts'
import { selectedPose } from './solution.ts'
import { passages } from './routes.ts'

export function viewLabels(event: Experience, body: Body) {
  return guide(event, body)?.places ?? Object.fromEntries(Object.entries(event.views)
    .filter(([id]) => !['wide', 'back', 'end'].includes(id)).map(([id, [name]]) => [id, name]))
}

export function context(player: Player) {
  const { event, cut } = player
  const frame = player.current()
  const { body, run, signal } = frame
  const live = guide(event, body)
  const sample = event.depiction?.sample(frame)
  const { exposure, molecular, axis } = sample ?? {}
  const labels = viewLabels(event, body)
  const chapters = replayChapters(event, cut, body)
  const routes = passages(player, chapters)
  const operations: Operation[] = ['position', 'explain', 'pause', 'resume', 'speed', 'seek', 'change', 'current', 'signal', 'source']
  const signals = Object.fromEntries(Object.entries(event.signals).map(([key, [name, unit]]) => [key, name + ' (' + unit + ')']))
  const samples = Object.fromEntries((player.sampler?.fields ?? []).map(f => [f.key, f.label + ' · ' + f.model.name]))
  const specimens = Object.fromEntries((event.specimens ?? []).filter(s => !s.model.deposit).map(s => [s.name, s.model.name]))
  const structures: Record<string, string> = {}
  if (player.marked) operations.push('restore')
  if (chapters.length) operations.push('replay')
  if (Object.keys(labels).length) operations.push('inspect')
  if (sample || event.journey) {
    operations.push('next', 'advance', 'follow', 'location')
    if (!frame.chart) operations.push('markers', 'colors')
    if (showsRedCells(event, frame, sample)) operations.push('redCells')
    if (Object.keys(routes).length) operations.push('passage')
  }
  if (event.journey) {
    for (const [place, id] of Object.entries(event.journey.sites)) {
      if (Object.hasOwn(labels, place)) structures[id] = place
    }
    operations.push('peak', 'faster', 'slower', 'balance')
    if (Object.hasOwn(signals, 'primaryMass')) operations.push('products', 'clearance')
  }
  if (run.track && run.fields.filter(f => f.group === run.channels[signal].group).length > 1) operations.push('compare')
  if (exposure?.amounts || exposure?.disposition) operations.push('balance')
  if (exposure?.amounts) operations.push('largest')
  if (exposure?.products || exposure?.amounts) operations.push('products')
  if (exposure?.disposition && molecular?.script.partition) operations.push('allocation')
  if (exposure?.products) operations.push('clearance', 'method')
  if (axis) {
    operations.push('phase')
    if (axis.kind === 'cycle') operations.push('landmark')
  }
  const binding = sample?.medicine?.binding ?? sample?.binding
  if (binding) structures[binding.id] = 'binding'
  for (const [key, site] of event.depiction?.bindingSignals ?? []) structures[site.id] = 'binding, signal ' + key
  const details = Object.fromEntries(Object.entries(live?.details ?? {})
    .filter(([key]) => Object.hasOwn(labels, key)))
  if (event.journey || molecular || binding) operations.push('molecular', 'replayMolecular', 'protein', 'atoms')
  const atBinding = binding && (sample?.visit ?? sample?.medicine)?.site === 'binding'
  const structural = (molecular?.weight ?? 0) > .5 || sample?.cortical?.place || atBinding || event.journey?.reference(frame)
  if (!frame.chart && !frame.solute && !frame.volume && structural) operations.push('distance', 'reference', 'evidence')
  if (player.sampler?.fields.length) operations.push('sample', 'count', 'replaySample')
  if (Object.keys(specimens).length) operations.push('single')
  if (frame.volume || frame.solute) operations.push('formula', 'calculation', 'colors', 'reference', 'evidence')
  const selected = frame.clip?.deposit ?? selectedPose(event, frame, sample)
  const deposited = frame.solute?.model.deposit ?? event.specimens?.find(s => s.name === selected)?.model.deposit
  if (deposited) operations.push('bound')
  if (deposited?.chemical && Object.hasOwn(specimens, deposited.chemical)) operations.push('free')
  const species = exposure?.amounts?.species.map(s => s.name) ?? []
  if (event.journey) {
    species.push(event.journey.substance)
    if (Object.hasOwn(signals, 'primaryMass')) species.push(event.journey.product)
  }
  return {
    event: event.id, selection: event.selection ?? 0, time: frame.source, unit: run.track ? run.clock : 'minutes',
    start: run.start ?? 0, end: run.horizon, rate: frame.rate, signal, view: sceneAt(event, frame),
    operations: [...new Set(operations)], labels, chapters, passages: routes, signals, samples, specimens, structures, details,
    tissues: event.journey ? [...Object.keys(signals), 'bladder'] : tissues, species,
  }
}

export type Scene = ReturnType<typeof context>
