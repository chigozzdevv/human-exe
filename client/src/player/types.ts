import type { AnalyticRun, Run } from '#simulation'
import type { session } from './session.ts'
import type { timeline } from './clock.ts'

export type Body = 'female' | 'male'
export interface Direction {
  body?: Body
  seconds: number
  horizon: number
  focus?: string | null
}
export interface Plan extends Direction {
  body: Body
  event: string
  route: string
  selection?: number
  signal?: string
  halfLife?: number | null
}
export interface Shot {
  id: string
  chapter: string
  to: number
  weight: number
  easeOut?: number
}
export interface Pose {
  atomic?:boolean
  yaw: number
  pitch: number
  zoom: number
  panX?: number
  panY?: number
}
export type Tracking = 'to' | 'through'
interface Position {
  signal: string
  body: Body
  pose: Pose
  view: string | null
  chart: boolean
  clip: { chapter: string, end: number, deposit?:string, field?:string, tracking?:Tracking } | null
}
export interface Playback extends Position {
  run: Run
  comparison: AnalyticRun | null
}
export interface Cursor {
  film: number
  rate: number
}
export type Bookmark = Playback & Cursor

export interface SavedPosition extends Position, Cursor {
  comparison: number | null
}
export interface Snapshot {
  version: 1
  source: string
  plan: Plan
  position: SavedPosition
  mark: SavedPosition | null
}
export type Film = ReturnType<typeof timeline> & {retime?:(fraction:number)=>number}
export type Player = ReturnType<typeof session>
export type Frame = ReturnType<Player['current']>
