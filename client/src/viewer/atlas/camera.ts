import { Box3, OrthographicCamera, Raycaster, Vector2, Vector3, MathUtils } from 'three'
import { belongs, catalog } from './catalog.ts'
import { layer } from './layers.ts'
import { overview, retreat, setView, view, visit, type View } from './state.ts'
import { gestures, type Point } from '../gestures.ts'
import type { streams } from '../flow/streams.ts'
import type { Anatomy } from './assets.ts'

const { clamp, lerp } = MathUtils
const pose = () => ({ yaw: .16, pitch: .015, zoom: 1, center: new Vector3() })
export interface Navigation {
  hint(p: Point | null, label?: string): void
  manual(): void
}
export function orbit(canvas: HTMLCanvasElement, active: () => Anatomy | null, redraw: () => void, flow?: ReturnType<typeof streams>, nav?: Navigation) {
  const camera = new OrthographicCamera()
  const goal = pose(), now = pose()
  const direction = new Vector3(), v = new Vector3(), ray = new Raycaster()
  let anchor: Point | undefined
  let beforeHead: ReturnType<typeof pose> | undefined
  let inHead = false
  function headBounds(a: Anatomy) {
    const skull = a.bounds.get('skull'), jaw = a.bounds.get('mandible')
    return skull && jaw ? skull.clone().union(jaw).expandByScalar(.006) : undefined
  }
  let initial = true, target: Box3 | null = null, span = 0, size = 1, shift = 0
  function reset(instant = false, a = active(), state = view()) {
    if (!a) return
    anchor = undefined
    if (!state.head) beforeHead = undefined
    inHead = false
    const { focus } = state
    target = (focus && a.bounds.get(focus)) || a.box
    if(focus?.startsWith('ureter_')){
      target=a.bounds.get('urinary')??target
    }
    if(focus==='bladder')target=target.clone().expandByScalar(.012)
    const neural = !focus && a.scale === 'body' && state.system === 'nerves'
    if (neural) {
      target = new Box3()
      for (const [name, box] of a.bounds) if (belongs(name, 'nerves')) target.union(box)
    }
    target.getCenter(goal.center)
    goal.yaw = a.scale === 'brain' ? 1.28 : a.scale === 'cortical' ? Math.PI : neural ? .105 : focus?.startsWith('nerve_') ? .17 : focus ? .38 : .16
    goal.pitch = a.scale === 'brain' ? .20 : focus==='heart' && state.surface==='slice' ? 1.22 : focus ? .105 : .015
    if(focus?.startsWith('ureter_')||focus==='urinary'||focus==='bladder')goal.yaw=2.94
    if(a.scale==='cortical'&&!focus)goal.center.set(0,0,0)
    goal.zoom = 1
    initial ||= instant
    redraw()
  }

  function atHead(a: Anatomy, p: Point) {
    const head = headBounds(a)
    if (!head || view().focus || view().head || view().system==='nerves') return false
    ray.setFromCamera(new Vector2(2*p.x/canvas.clientWidth,-2*p.y/canvas.clientHeight),camera)
    return ray.ray.intersectsBox(head)
  }
  function zoom(ratio: number, point?: Point) {
    nav?.manual()
    point ??= anchor
    const limit = !view().focus && view().scale === 'body' ? 35 : 14
    const next = clamp(goal.zoom * ratio, .62, limit)
    if (point) {
      const k = (1 / next - 1 / goal.zoom) * now.zoom
      pan(point.x * k, (point.y - shift * canvas.clientHeight) * k)
      anchor = point
    }
    goal.zoom = next
    redraw()
  }

  function pan(x: number, y: number) {
    nav?.manual()
    anchor = undefined
    if (!target) return
    v.set(-x, y, 0).applyQuaternion(camera.quaternion)
    goal.center.addScaledVector(v, span / Math.max(1, canvas.clientHeight))
    target.clampPoint(goal.center, goal.center)
    redraw()
  }
  function rotate(x: number, y: number) {
    nav?.manual()
    anchor = undefined
    goal.yaw += x
    goal.pitch = clamp(goal.pitch + y, -1.52, 1.52)
    redraw()
  }
  function pick(p: Point, twice = false, hover = false) {
    const a = active()
    if (!a || view().loading) return
    if (!hover) nav?.manual()
    if (a.scale === 'body' && view().system === 'vessels' && !view().focus && view().surface !== 'slice') {
      const match=flow?.hit(p,camera,canvas,a)
      if (match) {
        if (!hover) { setView({route:match.route??null}); anchor=p }
        nav?.hint(p,match.label||catalog.get(match.key??'')?.label)
        if (twice) {
          pan(-p.x,-p.y+shift*canvas.clientHeight)
          zoom(2.2)
        }
        return
      }
    }
    ray.setFromCamera(new Vector2(2*p.x/canvas.clientWidth,-2*p.y/canvas.clientHeight),camera)
    if (a.scale==='body' && atHead(a,p)) {
      if (hover) return nav?.hint(p,'Head')
      anchor=undefined
      visit({ head:true })
      return
    }
    const items = [...a.parts.values()].filter(m => layer(m.name,a,view()) === 'inner')
    for (const hit of ray.intersectObjects(items,false)) {
      if (view().surface === 'slice' && hit.point.sub(now.center).dot(direction) > cut()) continue
      if (!twice) {
        if (!hover) anchor = p
        return nav?.hint(p,catalog.get(hit.object.name)?.label)
      }
      break
    }
    if (!hover) anchor = p
    nav?.hint(null)
    if (twice) {
      zoom(2,p)
    }
  }
  const destroy = gestures(canvas, {
    active: () => !!active(), zoom, rotate, pan, pick, focus: p => pick(p, true),
    hover: nav ? p => p ? pick(p,false,true) : nav.hint(null) : undefined,
    reset: () => { nav?.manual(); reset() },
    key(key) {
      if (key === 'Escape') overview(view()) ? reset() : retreat()
      else if (key === ' ') setView(s => ({ moving: !s.moving }))
      else return false
      return true
    },
  })
  function cut() {
    if (!target) return 0
    const d = target.getSize(v)
    const extent = Math.abs(d.x * direction.x) + Math.abs(d.y * direction.y) + Math.abs(d.z * direction.z)
    return (view().depth / 100 - .5) * extent + target.getCenter(v).sub(now.center).dot(direction)
  }

  function step(a: Anatomy, factor: number, promptSpace: number, state: View = view()) {
    const w = canvas.clientWidth, h = canvas.clientHeight
    const mobile = w < 760 && h > 520
    const top = mobile && (state.head || a.scale!=='body' || state.focus) ? 121 : mobile ? 76 : 79
    const bottom = mobile ? 106 : 116
    const extra = clamp(promptSpace - bottom, 0, h * .25)
    const space = 1 - Math.min(.45, (top + bottom) / h) - extra / h
    const box = target!.getSize(v)
    const framing = state.focus || a.scale !== 'body' || state.system === 'nerves'
    const height = framing ? Math.max(box.y, box.x, box.z) * 1.14 : box.y
    const width = framing ? Math.max(box.x, box.z) * 1.27 : box.x * 1.16
    const fit = a.scale === 'cortical' && !state.focus ? Math.max(92,62*h/w) :
      Math.max(height / space, width * h / w / (mobile ? .77 : .83))
    if (a.scale==='body' && inHead!==state.head) {
      const head = headBounds(a)
      anchor = undefined
      inHead = state.head
      if (inHead && head) {
        beforeHead ??= { ...goal,center:goal.center.clone() }
        const d = head.getSize(new Vector3())
        head.getCenter(goal.center)
        goal.center.y -= d.y*.19
        goal.zoom = fit / Math.max(d.y*1.88,d.x*1.45*h/w)
      } else if (beforeHead) {
        Object.assign(goal,beforeHead)
        beforeHead=undefined
      }
    }
    const k = initial ? 1 : factor
    initial = false
    for (const prop of ['yaw', 'pitch', 'zoom'] as const) now[prop] = lerp(now[prop], goal[prop], k)
    now.center.lerp(goal.center, k*goal.zoom/now.zoom)
    size = lerp(size, fit, k)
    span = size / now.zoom
    const halfWidth = span * w / h / 2
    const targetShift = (top - bottom - extra) / (2 * h)
    shift = lerp(shift, targetShift, k)
    camera.left = -halfWidth
    camera.right = halfWidth
    camera.top = span * (.5 + shift)
    camera.bottom = span * (-.5 + shift)
    const range = a.scale === 'body' ? 4 : a.scale === 'brain' ? .54 : 1540
    camera.near = range * .25
    camera.far = range * 1.25
    direction.set(Math.sin(now.yaw) * Math.cos(now.pitch), Math.sin(now.pitch), Math.cos(now.yaw) * Math.cos(now.pitch))
    camera.position.copy(direction).multiplyScalar(range * .75).add(now.center)
    camera.lookAt(now.center)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const unsettled = Math.abs(now.yaw - goal.yaw) + Math.abs(now.pitch - goal.pitch) + Math.abs(now.zoom - goal.zoom)
      + Math.abs(targetShift - shift) + (Math.abs(fit - size) + now.center.distanceTo(goal.center)) / span
    return { unsettled: unsettled > .00025, cut: cut(), zoom: now.zoom, span, framing: { center: now.center.clone(), span, yaw: now.yaw, pitch: now.pitch, shift } }
  }
  return { reset, step, camera, destroy, zoom }
}
