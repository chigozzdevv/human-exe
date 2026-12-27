import { engine, firstOrder } from '../engine.ts'
import { networkRevision,previousNetwork } from '../kinetics.ts'
import { oral, profile, settings, type Balance } from '../oral.ts'
import source from '../../../../data/parameters/caffeine.json' with { type: 'json' }

export const parameters = Object.freeze({
  ...source,
  choices: Object.freeze(source.choices),
  horizonS: Object.freeze(source.horizonS),
})

export function validateHorizon(horizon: number) {
  const [minimum, maximum] = parameters.horizonS
  if (!Number.isInteger(horizon) || horizon * 60 < minimum || horizon * 60 > maximum)
    throw RangeError('Choose 60–1440 whole minutes.')
}

export function caffeine(halfLife = parameters.default, horizon = parameters.defaultMinutes) {
  const { absorptionPerHour: ka, dose, volumeLitres, choices } = parameters
  if (!choices.includes(halfLife)) throw RangeError('Use a 3, 5 or 8 hour half-life.')
  validateHorizon(horizon)
  const ke = Math.LN2 / halfLife
  const curve = firstOrder(ka, ke)

  function at(minutes: number): Record<string, number> & { gut: number, systemic: number, removed: number, plasma: number, rate: number } {
    if (!Number.isFinite(minutes) || minutes < 0 || minutes > horizon) throw RangeError('Outside run')
    const read = (i: number) => engine.caffeine(i, minutes, halfLife, ka, dose, volumeLitres)
    return { gut: read(0), systemic: read(1), removed: read(2), plasma: read(3), rate: read(4) }
  }

  return Object.freeze({
    id: 'caffeine.oral.v1', origin: 'Oral intake', horizon, halfLife,
    peak: curve.peak * 60, parameters, at,
  })
}

export function input(halfLife=parameters.default,version=profile.version) {
  const previous=version===profile.archive.version
  if (!parameters.choices.includes(halfLife)) throw RangeError('Use a 3, 5 or 8 hour half-life.')
  return {
    version, dose:parameters.dose, litres:previous?parameters.volumeLitres:profile.volumeLitres, halfLife,
    serving:profile.serving, solute:previous?{...profile.solutes.caffeine,barrierMlMin:profile.archive.barrierMlMin,renalShare:profile.archive.renalShare}:profile.solutes.caffeine,
  }
}

export function drink(halfLife=parameters.default,horizon=parameters.defaultMinutes,version=profile.version) {
  validateHorizon(horizon)
  const args=input(halfLife,version)
  const previous=version===profile.archive.version
  const network=version===profile.previousVersion?previousNetwork():networkRevision
  const settingsId=previous ? settings(args).slice(0,16) :
    [network,...settings(args),args.solute.molarMass,args.solute.product.molarMass]
  const run=oral(args)
  function at(minutes:number):Balance & Record<string,number> {
    if(!Number.isFinite(minutes)||minutes<0||minutes>horizon) throw RangeError('Outside run')
    return run.at(minutes)
  }
  return Object.freeze({
    id:'caffeine.'+args.version+'.'+[...settingsId,args.dose,args.serving.drinkMl,args.serving.initialMl,
      ...args.serving.voidMinutes,args.solute.primaryShare].join('.'),
    origin:'First sip',horizon,halfLife,parameters:{...parameters,volumeLitres:args.litres},peak:run.peak,brainPeak:previous?undefined:run.brainPeak,at,field:run.field,
  })
}
