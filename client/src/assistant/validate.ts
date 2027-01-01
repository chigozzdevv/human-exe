import type { Body } from '#player'
import { library, resolve } from '#events'
import { destination } from '../viewer/atlas/request.ts'
import { replayChapters } from '../player/replay.ts'
import type { Scene } from './scene.ts'
import { operations, type Intent, type Operation } from './intent.ts'
import { planFor } from './plan.ts'

const fields: Partial<Record<Operation, (keyof Intent)[]>> = {
  start: ['event', 'selection', 'seconds', 'minutes', 'focus', 'from', 'target', 'through', 'rate', 'signal'],
  anatomy: ['target'], inspect: ['target', 'signal'], signal: ['target'],
  advance: ['rate'], replayMolecular: ['rate'], speed: ['rate'], replay: ['target', 'rate', 'signal'],
  follow: ['target', 'from', 'rate', 'through'], passage: ['target', 'from'],
  seek: ['amount', 'unit'], change: ['amount', 'unit'],
  location: ['target', 'species', 'signal'], largest: ['species'],
  single: ['target', 'local'], count: ['target', 'local'], sample: ['target', 'local'],
  replaySample: ['target', 'local', 'rate'],
}

export function validate(intent: Intent, body: Body, scene?: Scene): boolean {
  if (!intent || typeof intent.op !== 'string' || !Object.hasOwn(operations, intent.op)) return false
  const { op, event, from, target, rate, through, signal, species, local } = intent
  const allowed = fields[op]
  if (Object.keys(intent).some(k => k !== 'op' && !allowed?.includes(k as keyof Intent))) return false
  if (rate !== undefined && ![.5, 1, 2].includes(rate)) return false
  if (local !== undefined && typeof local !== 'boolean') return false
  if (target !== undefined && (typeof target !== 'string' || !target)) return false
  if (through !== undefined && (typeof through !== 'boolean' || !target)) return false
  if (from !== undefined && (typeof from !== 'string' || !from || !target)) return false
  if (op === 'start') {
    if (!event || !library.has(event)) return false
    try {
      const plan = planFor({ ...intent, event }, body)
      if (!target) return true
      const run = resolve(event, plan.selection)
      const chapters = replayChapters(run, run.direct(plan), body)
      return chapters.includes(target) && (!from || chapters.includes(from))
    } catch { return false }
  }
  if (op === 'anatomy') return !!target && !!destination(target, body)
  if (['reset', 'closer', 'wider', 'back', 'identify'].includes(op)) return true
  if (!scene?.operations.includes(op)) return false
  if (species !== undefined && !scene.species.includes(species)) return false
  if (signal !== undefined && (typeof signal !== 'string' || !Object.hasOwn(scene.signals, signal))) return false
  if (from && !scene.chapters.includes(from)) return false
  switch (op) {
    case 'seek': case 'change':
      return intent.amount != null && Number.isFinite(intent.amount) && intent.amount >= 0 && intent.amount <= 1e6 &&
        ['minutes', 'seconds', 'hours', 'days', 'percent'].includes(intent.unit ?? '')
    case 'inspect': return !!target && Object.hasOwn(scene.labels, target)
    case 'speed': return rate != null
    case 'single': return !target || Object.hasOwn(scene.specimens, target)
    case 'sample': case 'count': case 'replaySample': return !target || Object.hasOwn(scene.samples, target)
    case 'signal': return !!target && Object.hasOwn(scene.signals, target)
    case 'location': return !target || scene.tissues.includes(target)
    case 'follow': return !target || scene.chapters.includes(target)
    case 'replay': return !!target && scene.chapters.includes(target)
    case 'passage': return !!target && Object.hasOwn(scene.passages, target) && (!from || scene.passages[target].includes(from))
    default: return true
  }
}
