import { engine, firstOrder } from '../engine.ts'
import { networkRevision, previousNetwork } from '../kinetics.ts'
import { oral, profile, settings, type Balance } from '../oral.ts'
import type { TourSpec } from '../../player/experience.ts'
import source from '../../../../data/parameters/caffeine.json' with { type: 'json' }
import recipe from '../../../../data/parameters/caffeine-tour.json' with { type: 'json' }
import complexes from '../../../../data/parameters/receptor.json' with { type: 'json' }

function formulation(substance: keyof typeof profile.solutes, data: typeof source, tour: typeof recipe) {
  const solute = profile.solutes[substance]
  const product = solute.product.name.toLowerCase()
  const sites = Object.freeze({
    receptor: complexes[substance].id, adenosine: complexes.adenosine.id, cyp: solute.enzyme,
  })
  const chemistry = Object.freeze({
    substance, product, name: substance[0].toUpperCase() + substance.slice(1), productName: solute.product.name,
    sites, notes: tour.molecular, reaction: solute.reaction, enzyme: solute.enzyme,
  })
  const parameters = Object.freeze({
    ...data, choices: Object.freeze(data.choices), horizonS: Object.freeze(data.horizonS),
  })

  function validateHorizon(horizon: number) {
    const [minimum, maximum] = parameters.horizonS
    if (!Number.isInteger(horizon) || horizon * 60 < minimum || horizon * 60 > maximum)
      throw RangeError('Choose ' + minimum / 60 + '–' + maximum / 60 + ' whole minutes.')
  }

  function validateHalfLife(halfLife: number) {
    if (!parameters.choices.includes(halfLife))
      throw RangeError('Choose a supported half-life in hours (' + parameters.choices.join(', ') + ').')
  }

  function input(halfLife = parameters.default, version = profile.version) {
    validateHalfLife(halfLife)
    const previous = version === profile.archive.version
    return {
      version, dose: parameters.dose, litres: previous ? parameters.volumeLitres : profile.volumeLitres,
      halfLife, serving: profile.serving,
      solute: previous ? { ...solute, barrierMlMin: profile.archive.barrierMlMin, renalShare: profile.archive.renalShare } : solute,
    }
  }

  function legacy(halfLife = parameters.default, horizon = parameters.defaultMinutes) {
    const { absorptionPerHour: ka, dose, volumeLitres } = parameters
    validateHalfLife(halfLife)
    validateHorizon(horizon)
    const curve = firstOrder(ka, Math.LN2 / halfLife)
    function at(minutes: number): Record<string, number> & {
      gut: number, systemic: number, removed: number, plasma: number, rate: number
    } {
      if (!Number.isFinite(minutes) || minutes < 0 || minutes > horizon) throw RangeError('Outside run')
      const read = (i: number) => engine.oral_signal(i, minutes, halfLife, ka, dose, volumeLitres)
      return { gut: read(0), systemic: read(1), removed: read(2), plasma: read(3), rate: read(4) }
    }
    return Object.freeze({
      id: substance + '.oral.v1', origin: 'Oral intake', horizon, halfLife,
      peak: curve.peak * 60, parameters, chemistry, at,
    })
  }

  function drink(halfLife = parameters.default, horizon = parameters.defaultMinutes, version = profile.version) {
    validateHorizon(horizon)
    const args = input(halfLife, version)
    const previous = version === profile.archive.version
    const network = version === profile.previousVersion ? previousNetwork() : networkRevision
    const settingsId = previous ? settings(args).slice(0, 16) :
      [network, ...settings(args), solute.molarMass, solute.product.molarMass]
    const run = oral(args)
    function at(minutes: number): Balance & Record<string, number> {
      if (!Number.isFinite(minutes) || minutes < 0 || minutes > horizon) throw RangeError('Outside run')
      return run.at(minutes)
    }
    return Object.freeze({
      id: substance + '.' + args.version + '.' + [...settingsId, args.dose, args.serving.drinkMl, args.serving.initialMl,
        ...args.serving.voidMinutes, solute.primaryShare].join('.'),
      origin: 'First sip', horizon, halfLife, parameters: { ...parameters, volumeLitres: args.litres },
      chemistry, peak: run.peak, brainPeak: previous ? undefined : run.brainPeak, at, field: run.field,
    })
  }

  return { parameters, chemistry, recipe: tour, validateHorizon, input, legacy, drink }
}

const formulas = new Map<string, ReturnType<typeof formulation>>()
for (const model of [formulation('caffeine', source, recipe)]) formulas.set(model.chemistry.substance, model)

export function drinkModel(substance: string) {
  const model = formulas.get(substance)
  if (!model) throw RangeError('Unsupported drink solute ' + substance)
  return model
}

export function drinkFor(spec: TourSpec) {
  if (spec.model !== 'drink' || !spec.solutes?.plasma) throw RangeError('Missing drink profile')
  const model = drinkModel(spec.solutes.plasma)
  if (spec.solutes.venous !== model.chemistry.substance || spec.solutes.primaryPlasma !== model.chemistry.product)
    throw RangeError('Mismatched drink solutes')
  return model
}

type Model = ReturnType<typeof drinkModel>
export type DrinkRun = ReturnType<Model['drink']> | (ReturnType<Model['legacy']> & { field?: never, brainPeak?: never })
