import type { Frame } from '#player'
import type { Tour } from '../player/experience.ts'
import type { Intent } from './intent.ts'

const compartments: Record<string, string> = {
  myocardium: 'heart muscle', gonadal: 'the paired gonadal tissue pool', bladderWall: 'the bladder wall tissue',
  pelvic: 'the combined pelvic tissue pool', bowelTissue: 'intestinal tissue after uptake',
  lungTissue: 'lung tissue', spleenTissue: 'spleen tissue', renalTissue: 'kidney tissue',
}

export function explainTour(tour: Tour) {
  return function explain({ op, target, species }: Intent, frame: Frame): string {
    const { minutes, run } = frame
    if (run.track) throw TypeError('Expected an analytic run')
    const { product, substance } = run.chemistry
    const values = run.at(minutes)
    const fmt = (v: number) => v.toFixed(2)
    if (op === 'peak') return 'The ' + run.halfLife + ' h model reaches peak ' + (run.field ? 'arterial concentration' : 'plasma proxy') +
      ' at ' + fmt(run.peak) + ' min, independent of the camera hold.'
    if (op === 'source') return tour.explanations[tour.views[frame.view].explanation]
    if (!run.field) return fmt(values.systemic) + ' mg systemic, ' + fmt(values.gut) + ' mg in the gut and ' + fmt(values.removed) + ' mg removed.'
    if (op === 'products' || species === product) {
      if (target === 'bladder') return 'The bladder holds ' + fmt(values.primaryBladder) + ` mg of ${product}. ` +
        fmt(values.primaryVoided) + ' mg has left the body.'
      return 'Blood and tissues hold ' + fmt(values.primaryMass) + ` mg of ${product}. Of the ` +
        fmt(values.primaryFormed) + ' µmol formed, ' + fmt(values.primaryCleaved) + ' µmol has undergone further metabolism.'
    }
    if (op === 'clearance' || target === 'bladder') return 'The bladder holds ' + fmt(values.bladderParent) +
      ` mg ${substance} and ` + fmt(values.bladderProduct) + ' mg equivalent of products. ' + fmt(values.outside) +
      ' mg equivalent has left the body.'
    if (target === 'venous') return 'The arm vein model gives ' + values.venous.toFixed(3) +
      ' mg/L, compared with ' + values.plasma.toFixed(3) + ' mg/L at the aortic outlet.'
    if (target && Object.hasOwn(compartments, target) && Object.hasOwn(values, target)) return 'The model estimates ' +
      values[target].toFixed(3) + ` mg of ${substance} in ` + compartments[target] + ', excluding blood in the vessels.'
    if (target && Object.hasOwn(tour.signals, target)) {
      const [name, unit] = tour.signals[target]
      return name + ' · ' + values[target].toFixed(3) + ' ' + unit + '.'
    }
    return fmt(values.systemic) + ' mg systemic including ' + fmt(values.blood) + ' mg in blood and ' +
      fmt(values.brain) + ' mg in model brain tissue. ' + fmt(values.gut - values.pending) +
      ' mg is in transit or the gut. ' + fmt(values.converted) + ' mg has been transformed. ' + fmt(values.pending) + ' mg is still in the cup.'
  }
}
