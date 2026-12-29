import type { Body, Frame, Player } from '#player'
import { stops } from '../../player/replay.ts'
import { headward } from '../../player/transit.ts'
import type { Observation } from '../../simulation/activity.ts'
import type { connection } from '../../config.ts'

const circulation = ['blood', 'heart', 'vein', 'lungs', 'artery', 'infusion', 'pressure']
const neural = ['brain', 'barrier', 'csf', 'cell', 'receptor', 'adenosine', 'surface', 'back', 'wide', 'synapse', 'micrograph']
const kidneys = ['kidney', 'glomerulus', 'tubule', 'carrier', 'bladder', 'ureter', 'filtration']
const regions = {
  chambers: circulation,
  chest: [...circulation, 'mouth', 'airway', 'trachea', 'alveolus', 'diaphragm', 'phrenic'],
  brain: [...neural, 'pituitary'],
  cortical: neural,
  renal: kidneys,
  glomerulus: kidneys,
  hepatocyte: ['liver', 'sinusoid', 'hepatocyte', 'cyp'],
  lymph: ['lacteal', 'lymph', 'duct'],
  muscle: ['motor', 'muscle', 'joint', 'fibre', 'forearm', 'adipose', 'channel', 'junction'],
}
export type Resource = keyof typeof regions
type Window = { start: number, end: number }
type Route = Map<Resource, Window[]>
const routes = new WeakMap<Player, Partial<Record<Body, Route>>>()

function route(player: Player, body: Body) {
  const saved = routes.get(player) ?? {}
  if (saved[body]) return saved[body]
  const table: Route = new Map()
  const visits = stops(player.event, player.cut, body)
  for (const group of Object.keys(regions) as Resource[]) {
    const scenes = new Set(regions[group])
    if (player.event.journey) {
      if (group === 'renal' || group === 'glomerulus') {
        scenes.add('liver')
        scenes.add('end')
      }
    }
    const windows: Window[] = []
    for (const visit of visits) {
      if (scenes.has(visit.id)) windows.push(visit)
      else if (player.event.journey && visit.id === 'blood' && (group === 'brain' || group === 'cortical')) {
        const { start, end } = visit
        windows.push({ start: start + (end - start) * headward, end })
      }
    }
    table.set(group, windows)
  }
  saved[body] = table
  routes.set(player, saved)
  return table
}

export function resourceId(group: Resource, body: Body) {
  return group === 'renal' || group === 'muscle' || group === 'chest' || group === 'lymph' ? group + '-' + body : group
}

function transfer(group: Resource, frame: Frame, bytes: (id: string) => number) {
  const size = bytes(resourceId(group, frame.body))
  switch (group) {
    case 'chambers': return size + bytes('myocardium')
    case 'renal': return size + bytes('kidney')
    case 'cortical': return size + bytes('neuropil') + bytes('cortex') + bytes('neuron') + bytes('detail')
    case 'muscle': return size + bytes('layers-anatomy-' + frame.body)
    default: return size
  }
}

export function resources(frame: Frame, reading?: Observation) {
  const candidates = new Set<Resource>(['chest', 'chambers'])
  const full = !frame.run.track && frame.run.field
  const areas = reading?.exposure?.spec.areas, m = reading?.medicine
  if (!reading || areas?.includes('brain') || m?.targets?.includes('barrier') || reading.axis) candidates.add('brain')
  if (!reading || areas?.includes('barrier') || m?.targets?.includes('barrier')) candidates.add('cortical')
  if (full || m?.product || m?.microscope || areas?.includes('sinusoid')) candidates.add('hepatocyte')
  if (full || reading?.filtration || areas?.includes('glomerulus') || m?.effect === 'diuresis') candidates.add('glomerulus')
  if (full || reading?.filtration || areas?.includes('kidney') || m?.renal) candidates.add('renal')
  if (reading?.gut?.serving || areas?.includes('lymph')) candidates.add('lymph')
  if (reading?.mode === 'effort' || areas?.some(s => s === 'joint' || s === 'muscle' || s === 'adipose') ||
      m?.effect === 'block' || m?.route === 'muscular') candidates.add('muscle')
  return candidates
}

export function stream(player: Player, frame: Frame, reading: Observation | undefined,
  network: ReturnType<typeof connection>, bytes: (id: string) => number, preview = false) {
  const candidates = resources(frame, reading)
  const schedule = route(player, frame.body)
  const now: string[] = [], future: { id: string, seconds: number, bytes: number }[] = []
  const prepare: string[] = []
  const action = reading?.medicine ?? reading?.visit
  const current = [frame.view, reading?.inspection, action?.site, action?.locked ? undefined : action?.from, reading?.molecular?.host]
  const until = frame.clip?.end ?? player.cut.seconds
  for (const group of candidates) {
    const id = resourceId(group, frame.body)
    const visits = schedule.get(group)!
    const live = current.some(site => site && regions[group].includes(site))
    const next = visits.find(span => span.end >= frame.film && span.start <= until)
    if (live || !visits.length || next && next.start <= frame.film) now.push(id)
    else if (next && !network.limited && (frame.playing || preview)) {
      // Construct the filtration surfaces before animation starts to avoid blocking a moving camera.
      if (frame.film === 0 && group === 'glomerulus') prepare.push(id)
      else future.push({ id, seconds: (next.start - frame.film) / frame.rate, bytes: transfer(group, frame, bytes) })
    }
  }
  future.sort((a, b) => a.seconds - b.seconds)
  let size = 0, count = 0, deficit = 0
  // Work back from the tightest deadline, allowing time for decoding and shader compilation.
  for (const [i, item] of future.entries()) {
    size += item.bytes
    if (item.seconds <= 3 + size / network.bytesPerSecond) count = i + 1
    deficit = Math.max(deficit, size - network.bytesPerSecond * Math.max(0, item.seconds - 1))
  }
  // Keep heavy scene construction out of playback when the entire route fits in a second of transfers.
  let start = 0
  if (frame.film === 0 && frame.playing && !preview) {
    if (size <= network.bytesPerSecond) deficit = size
    while (start < future.length && deficit > 0) {
      const item = future[start++]
      prepare.push(item.id)
      deficit -= item.bytes
    }
  }
  return { now, prepare, ahead: future.slice(start, count).map(job => job.id), candidates }
}
