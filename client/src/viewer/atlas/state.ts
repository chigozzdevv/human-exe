import { create } from 'zustand'
import { urinaryPart } from '../renal/drainage.ts'
import { localView } from '../pelvis/fit.ts'
import { pulmonaryPart } from '../chest/fit.ts'
import { wallRegions } from '../gut/format.ts'
import { stops, depthOf, lastStop, type Stop } from './journey.ts'
import type { Destination } from './request.ts'
import type { Scale, Surface, System } from './catalog.ts'

export type ArteryView = 'cutaway' | 'lumen' | 'wall'

type Place = Pick<View, 'scale'|'system'|'artery'|'focus'|'surface'|'depth'|'opacity'|'head'|'whole'|'route'|'previous'>
export interface View {
  head: boolean
  trail: Place[]
  displayed: Stop
  movingCamera: boolean
  roundTrip: boolean
  hint: { text: string, x: number, y: number } | null
  route: number | null
  artery: ArteryView | null
  fromArtery: ArteryView | null
  system: System
  scale: Scale
  focus: string | null
  surface: Surface
  opacity: number
  depth: number
  previous: Pick<View, 'depth' | 'surface' | 'opacity'> | null
  moving: boolean
  whole: boolean
  error: string
  loading: boolean
  buffering: boolean
  rejoining: boolean
  revision: number
}

export const home = { head:false, trail:[] as Place[], roundTrip: false, route: null, artery: null, fromArtery: null, system: 'all', scale: 'body', focus: null, surface: 'glass', opacity: 26, depth: 50, previous: null, whole: false } as const
export const useAtlas = create<View>(() => ({
  ...home, displayed:'body', movingCamera: false, hint: null, moving: !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  error: '', loading: true, buffering: false, rejoining:false, revision: 0,
}))
export const view = useAtlas.getState
export const setView = useAtlas.setState
export function selectSystem(system: System) {
  setView(s => ({ ...home, system, revision: s.revision + 1 }))
}
export function level(scale: Scale) {
  setView(s => ({ ...home, scale, system: s.system, fromArtery: scale === 'cortical' ? s.artery : null, revision: s.revision + 1 }))
}
export function artery(mode: ArteryView) {
  setView(s => ({ ...home, scale: 'brain', artery: mode, system: s.system, loading: false, revision: s.revision + 1 }))
}
function focusSurface(key:string):Surface {
  if(localView(key))return 'glass'
  if(key==='heart') return 'slice'
  if(key.startsWith('nerve_')||key==='spinal_cord')return 'glass'
  if(pulmonaryPart(key)||wallRegions.some(k=>k===key)||urinaryPart(key)) return 'glass'
  return 'surface'
}
export function inspect(key: string | null) {
  if (view().scale === 'body' && key === 'brain') return level('brain')
  setView(s => {
    const previous = s.previous ?? { surface: s.surface, depth: s.depth, opacity: s.opacity }
    const revision = s.revision + 1
    if (!key) return { ...previous, focus: null, previous: null, revision }
    const surface=focusSurface(key)
    return { focus: key, route: null, depth: 50, surface, previous, revision }
  })
}
export function overview(s: View) {
  return s.scale === 'body' && !s.head && !s.focus && s.system === 'all' && !s.whole && s.route==null
}
export function travel(step: number) {
  const s = view()
  if (step < 0 && s.focus) return inspect(null)
  const current = depthOf(s)
  if (current === 0 && step <= 0) return selectSystem('all')
  toDepth(current + step)
}
export function toDepth(depth: number) {
  const stop = stops[Math.max(0,Math.min(lastStop,Math.round(depth)))]
  if (stop === 'body' || stop === 'brain' || stop === 'cortical') level(stop)
  else artery(stop)
}
export function retreat() {
  const s = view()
  if (s.trail.length || s.focus || s.route != null || s.scale === 'body') goBack()
  else travel(-1)
}

function locationOf({ scale,system,artery,focus,surface,depth,opacity,head,whole,route,previous }: View): Place {
  return { scale,system,artery,focus,surface,depth,opacity,head,whole,route,previous }
}

export function visit(target: Destination) {
  setView(s => {
    const base = { ...home, revision:s.revision+1 }
    if ('trip' in target) return { ...base, scale:'cortical' as const, roundTrip:true }
    if ('system' in target) return { ...base, system:target.system, whole:target.system==='all' }
    const next: Place = { ...base,system:s.system }
    if ('head' in target) {
      next.head = true
      if (s.scale==='body') { next.surface=s.surface; next.opacity=s.opacity; next.depth=s.depth }
    } else if ('artery' in target) {
      next.scale = 'brain'
      next.artery = target.artery
    } else {
      next.scale = target.scale
      next.focus = target.key
      if(target.key?.startsWith('nerve_'))next.system='nerves'
      if (target.key) next.surface = focusSurface(target.key)
    }
    const same = s.scale===next.scale && s.artery===next.artery && s.focus===next.focus && s.head===next.head
    const trail = same ? s.trail : [...s.trail.slice(-23),locationOf(s)]
    return { ...base,...next,trail }
  })
}
export function goBack() {
  const { focus, scale, fromArtery, artery: mode, route,trail,previous } = view()
  if (route!=null) return setView({route:null})
  if (focus && previous) return inspect(null)
  if (trail.length) return setView(s => ({
    ...home,...trail[trail.length-1],trail:trail.slice(0,-1),revision:s.revision+1,
  }))
  if (focus) inspect(null)
  else if (fromArtery) artery(fromArtery)
  else if (mode && mode !== 'cutaway') artery('cutaway')
  else if (mode) level('brain')
  else if (scale === 'body') selectSystem('all')
  else level(scale === 'brain' ? 'body' : 'brain')
}
export function cameraAction(action: 'in' | 'out' | 'reset') {
  window.dispatchEvent(new CustomEvent('atlas-camera', { detail: action }))
}
