import type { Track } from './types.ts'
import { engine, firstOrder } from './engine.ts'
import parameters from '../../../data/parameters/ibuprofen.json' with { type: 'json' }

export function ibuprofen(): Track[] {
  return parameters.absorptionPerHour.map(illustration)
}

function illustration(absorption: number): Track {
  const curve = firstOrder(absorption, Math.LN2 / parameters.halfLifeHours)
  const time = Array.from({ length: parameters.horizonMinutes + 1 }, (_, i) => i)
  const gut = time.map(t => 100 * engine.remaining(absorption, t / 60))
  const systemic = time.map(t => 100 * curve.systemic(t / 60))
  return {
    title: 'Ibuprofen · absorption ' + absorption + ' h⁻¹', kind: 'Normalized illustration',
    clock: 'minutes', time,
    credit: 'Human.exe §9 · First-order oral illustration, ' + parameters.halfLifeHours + ' h half-life.',
    note: '100% at intake. Calculated peak at ' + Math.round(curve.peak * 60) +
      ' min. No dose, pain relief or enzyme activity is inferred.',
    groups: [{ name: 'Example input', unit: '%', series: [
      { name: 'Gut', values: gut }, { name: 'Systemic', values: systemic },
      { name: 'Removed', values: time.map((_, i) => Math.max(0, 100 - gut[i] - systemic[i])) },
    ] }],
  }
}
