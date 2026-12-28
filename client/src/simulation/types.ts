import type { drink } from './caffeine/model.ts'
import type { caffeine } from './caffeine/model.ts'
import type { recording, units } from './recording.ts'

export type Samples = (number | null)[]
export type ClockUnit = keyof typeof units
export interface Series {
  name: string
  values: Samples
  sd?: Samples
  sem?: Samples
  meanChange?: Samples
  sdOfChange?: Samples
  changeUnit?: string
  n?: number
  studyGroup?: string
}

export interface SignalGroup {
  name: string
  unit: string
  series: Series[]
  statistic?: string
  digits?: number
  rounding?: number
  column?: string
}

export interface Track {
  title: string
  kind: string
  clock: ClockUnit
  time: number[]
  groups: SignalGroup[]
  note: string
  citation?: string
  scenario?: string
  samples?: number
  sha512?: string
  origin?: string
  missing?: string
  credit?: string
  detail?: string
  case?: string
  version?: string
  terms?: string
  study?: string
  paired?: number
  reference?: string
}

export type AnalyticRun = (ReturnType<typeof drink> | (ReturnType<typeof caffeine> & { field?:never, brainPeak?:never })) & {
  track?: never
  time?: never
  start?: never
  index?: never
  channels?: never
  unit?: never
}
export type RecordedRun = ReturnType<typeof recording> & { halfLife?: never }
export type Run = AnalyticRun | RecordedRun
export type Field = RecordedRun['fields'][number]
export type Readings = Record<string, number | null>
export type Signals = Record<string, readonly [label: string, unit: string]>
