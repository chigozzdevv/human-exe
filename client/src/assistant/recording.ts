import { account } from '../simulation/exposure/balance.ts'
import { productBreakdown, productSummary } from '../simulation/exposure/products.ts'
import { allocation } from '../simulation/molecular/partition.ts'
import { amountsAnswer } from './balance.ts'
import { location } from './location.ts'
import type { Player } from '#player'
import type { Intent, Unit } from './intent.ts'

const seconds: Record<Unit, number> = { seconds: 1, minutes: 60, hours: 3600, days: 86400, percent: 1 }

export function timeAction(player: Player, { op, amount, unit }: Intent) {
  const frame = player.current()
  const { run, values, signal, source, sampled } = frame
  const clock = run.track ? run.clock : 'minutes'
  if (!unit || !Object.hasOwn(seconds, unit) || amount == null || !Number.isFinite(amount) || amount < 0)
    throw RangeError('Choose a supported time and unit.')
  if ((unit === 'percent') !== (clock === 'percent')) return 'This source uses ' + clock + '.'
  const delta = amount * seconds[unit] / seconds[clock]
  const t = op === 'change' ? source - delta : delta
  if (t > run.horizon || t < (run.track ? run.start : 0) && (op === 'seek' || run.track)) throw RangeError('Outside the available source range.')
  if (op === 'seek') {
    player.jump(t)
    if (!run.track) return 'At ' + t + ' minutes after intake.'
    const axis = player.event.depiction?.sample(player.current()).axis
    return axis?.summary ?? 'Source position ' + t + ' ' + run.unit + '.'
  }
  if (run.track) {
    const before = run.index(t)
    const field = run.channels[signal]
    if (field.values[before] == null || values[signal] == null) return 'A reading is missing at one or both endpoints.'
    return field.label + ' · ' + field.values[before] + ' at ' + run.time[before] + ' ' + run.unit +
      ' to ' + values[signal] + ' at ' + sampled + ' ' + run.unit + ' (' + field.unit + ').'
  }
  if (t < 0 && source === 0) return 'The interval starts before intake. No earlier data is available.'
  const [name, label] = player.event.signals[signal]
  const before = run.at(Math.max(0, t))[signal]
  const after = values[signal]
  if (after == null) return 'Reading unavailable.'
  const elapsed = source < 1 ? Number((source * 60).toPrecision(3)) + ' s' : Number(source.toFixed(2)) + ' min'
  const interval = t < 0 ? 'This covers the ' + elapsed + ' since intake. ' : ''
  return interval + name + ' changed from ' + before.toFixed(2) + ' to ' + after.toFixed(2) + ' ' + label +
    ' (' + (after - before).toFixed(2) + ' ' + label + ').'
}

export function measurement(player: Player, intent: Intent) {
  const { op, target, species, signal } = intent
  const { event } = player
  const frame = player.current()
  const { run, values, sampled, row } = frame
  if (op === 'signal' || op === 'current') {
    const key = target ?? frame.signal
    if (!Object.hasOwn(event.signals, key)) throw RangeError('That measurement is unavailable.')
    if (op === 'signal') player.signal(key)
    const [name, unit] = event.signals[key]
    const value = values[key]
    const time = sampled + ' ' + (run.unit || 'min')
    return name + ' · ' + (value == null ? 'Unavailable' : value + ' ' + unit) + ' at ' + time +
      (run.track && op === 'current' ? ' · ' + run.track.kind : '')
  }
  if (!event.track) return event.explain(intent, frame)
  if (!run.track) throw TypeError('Expected a recording')
  if (op === 'source') return run.track.note + ' ' + event.entry.limit
  if (op === 'compare') {
    const fields = run.fields.filter(f => f.group === run.channels[frame.signal].group)
    if (fields.length < 2) return 'No second series for this signal.'
    return fields.map(f => f.label + ' · ' + (f.values[row] == null ? 'Unavailable' : f.values[row] + ' ' + f.unit)).join(' / ') +
      ' at ' + sampled + ' ' + run.unit
  }
  const state = event.depiction?.sample(frame)
  if (!state) return
  if (op === 'location') return location(event, frame, state, target, species, signal)
  if (state.axis) {
    if (op === 'phase') return state.axis.summary + '. ' + state.axis.qualifier
    if (state.axis.kind === 'cycle' && op === 'landmark') {
      player.jump(15)
      return 'Standardised LH reference day 15. ' + event.depiction!.sample(player.current()).axis!.summary
    }
  }
  const { amounts, disposition, products } = state.exposure ?? {}
  if (amounts && (op === 'balance' || op === 'products' || op === 'largest')) return amountsAnswer(amounts, op, species)
  if (products) {
    if (op === 'products') return productBreakdown(products)
    if (op === 'clearance') return products.limits + ' ' + productSummary(products)
    if (op === 'method') return products.method + ' ' + products.limits
  }
  if (disposition && op === 'balance') return account(disposition)
  if (disposition && op === 'allocation' && state.molecular) return allocation(state.molecular.script, disposition)
}
