import type { Body, Direction, Film, Frame, Plan } from '#player'
import type { Depiction } from '../simulation/activity.ts'
import type { Transport } from '../simulation/transport.ts'
import type { AnalyticRun, RecordedRun, Signals, Track } from '#simulation'

export interface CatalogEntry {
  id: string
  name: string
  aliases: string[]
  substance?: string
  route: string
  category: string
  subcategory: string
  status: 'model'|'study'|'analytical'|'illustration'|'measurements'|'recording'|'reference'|'archive'
  refs: Partial<Record<string, string>>
  focus: string
  limit: string
  evidence: string
}
export interface Entry extends CatalogEntry {
  tracks: Track[]
  gap?: string
  terms?: string
}

export type Interpretation = { entry?: Entry, fixed?: boolean } & (
  | { plan: Plan, follow?: string, error?: never }
  | { plan?: never, follow?: never, error: string }
)
export type ViewMap = Record<string, readonly [title: string, caption: string]>
export type Subject = { asset: string, scale: string, source: string, units: number, unit: string }
export type Lens = [x: number, y: number, z: number, span: number, yaw: number, pitch: number]
export type Motion = { heart: number, lungs: number }
export type Anatomy = {
  subject?: (frame: Frame) => Subject
  lens?: (frame: Frame, reduced?: boolean) => Lens
  highlight?: (view: string, part: string) => boolean
  motion?: (frame: Frame) => Motion
  explanation?: string
}
interface Presentation extends Anatomy {
  specimens?:ReturnType<typeof import('../simulation/molecular/solution.ts').structures>
  solutes?:import('../simulation/molecular/solution.ts').Solutes
  depiction?: Depiction
  previous?: () => Experience
  revision?: (source:string) => Experience | undefined
  journey?: {
    arrivals?: Record<string,[string,number]>
    warm?: readonly number[]
    edit?:(options:Direction,peak?:number,record?:{id:string,source:string})=>{cut:Film,edition?:string}
    sample: (frame:Frame) => Transport
    place?: (frame:Frame) => string
    route?: (from:string|undefined,to:string,blood:boolean) => [chapter:string,explanation:string]|undefined
    cue: (frame:Frame) => string
    detail: (frame:Frame) => string
    substance: string
  }
  id: string
  name: string
  route: string
  references: readonly Body[]
  signals: Signals
  views: ViewMap
  chapters: Record<string, string>
  replayThrough: Record<string, string>
  direct: (direction: Direction, moment?:number) => Film
}
export interface DirectedEvent extends Presentation {
  track?: never
  entry?: never
  selection?: never
  model: (halfLife?: number, horizon?: number) => AnalyticRun
  explain: (text: string, frame: Frame) => string
}
export type Region = 'brain' | 'vessels' | 'muscles'
export interface RecordedEvent extends Presentation {
  regions?: Record<string, Region>
  entry: Entry
  track: Track
  initialSignal: string
  selection: number
  model: () => RecordedRun
}
export type Experience = DirectedEvent | RecordedEvent

export type Scene =
  | { type: 'thorax', organs: ('heart' | 'lungs')[] }
  | { type: 'digestion', organ: string }
  | { type: 'molecule', asset: string, source: string }

export interface Cue {
  id: string
  title: string
  rule: 'maximum' | 'after-positive'
  signal: string
  unit?: string
  scenario?: string
}

export interface CameraMove {
  from: string
  to?: string
  start?: number
  stop?: number
  arc?: number
  fixed?: string
  zoom?: number
  yaw?: number
  pitch?: number
}
export interface TourView {
  label: string
  caption: string
  subject: string
  highlight: string[]
  explanation: string
  camera: CameraMove
}
export interface TourSpec {
  solutes?:import('../simulation/molecular/solution.ts').Solutes
  kind: 'directed'
  title: string
  model: 'caffeine'
  recording: string
  previousPrimary?:string
  liquid?:{dark:string,light:string}
}
interface TourEdit {
  revision:string
  extra:Record<string,number>
}
export interface Tour extends TourSpec {
  peakSeconds:number
  references: Body[]
  signals: Signals
  chapters: Record<string, string>
  focuses: string[]
  focusAliases: Record<string, string>
  arrivals?: Record<string,[string,number]>
  replayThrough: Record<string, string>
  explanations: Record<string, string>
  subjects: Record<string, Subject>
  targets: Record<Body, Record<string, Lens>> & Record<string, Lens | Record<string, Lens>>
  views: Record<string, TourView>
  emphasis?:Record<string,TourEdit>
  clearance?:TourEdit
  archive?: Tour['stages']
  stages: { view: string, until: number | 'arrival' | 'peak' | 'returnStart' | 'returnEnd' | 'finish' | 'end',
    weight: number, chapter?: string, extended?: boolean }[]
  returnMinutes: number
  closingMinutes: number
}
export interface Playback {
  solutes?:Record<string,string>|(Record<string,string>|null)[]
  regions?: Record<string, Region>
  kind: 'recorded'
  recording?: string
  model?: 'ibuprofen'|'meal'
  portions?: import('../simulation/food/composition.ts').Portion[]
  molecular?: import('../simulation/molecular/program.ts').Selection | import('../simulation/molecular/program.ts').Selection[]
  primary: string | string[]
  scene?: Scene
  binding?: string
  rhythm?: import('../simulation/rhythm.ts').Rhythm
  poses?: Record<string,string>
  pathway?: import('../simulation/exposure/path.ts').Pathway | import('../simulation/exposure/path.ts').Pathway[]
  transport?: import('../simulation/medicine/traces.ts').Binding
  chapter?: Cue
  preparations?: Record<string, number>
  defaultRun?: number
  signals?: Record<string, string>
  drinkable?: boolean
}

export type Definition = TourSpec | Playback | { kind: 'evidence', missing: string }
export type EventFile = Omit<Entry, 'tracks'> & { order?: number, playback: Definition }
