export type Point = { x: number, y: number }
interface Actions {
  active(): boolean
  pan(x: number, y: number): void
  rotate(x: number, y: number): void
  zoom(factor: number, anchor?: Point): void
  pick?(p: Point): void
  focus(p: Point): void
  hover?(p: Point | null): void
  reset(): void
  key?(key: string): boolean
}

export function gestures(canvas: HTMLCanvasElement, actions: Actions) {
  const listener = new AbortController()
  const opts = { signal: listener.signal }
  const held = new Map<number, Point>()
  const point = (e: MouseEvent) => {
    const box = canvas.getBoundingClientRect()
    return { x: e.clientX - box.left - box.width / 2, y: e.clientY - box.top - box.height / 2 }
  }
  const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
  let dragged = false, timer = 0, lastDoubleTap = -Infinity
  let tap: { p: Point, time: number } | undefined
  function cancel() {
    clearTimeout(timer)
    tap = undefined
  }
  if (actions.hover) {
    let pending = 0
    const clear = () => { clearTimeout(pending); actions.hover?.(null) }
    canvas.addEventListener('pointerleave',clear,opts)
    canvas.addEventListener('pointerdown',clear,opts)
    canvas.addEventListener('wheel',clear,opts)
    canvas.addEventListener('pointermove',e => {
      if (!actions.active() || e.pointerType !== 'mouse' || held.size) return
      clearTimeout(pending)
      const p = point(e)
      pending = window.setTimeout(() => { if (actions.active() && !held.size) actions.hover?.(p) },145)
    },opts)
    listener.signal.addEventListener('abort',() => clearTimeout(pending))
  }
  canvas.addEventListener('pointerdown', e => {
    if (!actions.active()) return
    canvas.setPointerCapture(e.pointerId)
    held.set(e.pointerId, point(e))
    dragged = held.size > 1
    if (dragged) cancel()
  }, opts)
  canvas.addEventListener('pointermove', e => {
    const before = held.get(e.pointerId)
    if (!before || !actions.active()) return
    const p = point(e)
    if (!dragged && distance(before, p) < 4) return
    dragged = true
    cancel()
    held.set(e.pointerId, p)
    const dx = p.x - before.x, dy = p.y - before.y
    if (held.size === 2) {
      const other = [...held.values()].find(v => v !== p)!
      const gap = distance(before, other)
      if (gap > 1) actions.zoom(distance(p, other) / gap, { x: (before.x + other.x) / 2, y: (before.y + other.y) / 2 })
      actions.pan(dx / 2, dy / 2)
    } else if (e.shiftKey || e.buttons === 2 || e.buttons === 4) actions.pan(dx, dy)
    else if (held.size === 1) actions.rotate(-dx * .008, dy * .008)
  }, opts)
  canvas.addEventListener('pointerup', e => {
    if (!held.delete(e.pointerId) || dragged || !actions.active() || e.button !== 0) return
    const p = point(e)
    if (e.pointerType === 'mouse') {
      cancel()
      if (actions.pick) timer = window.setTimeout(() => actions.active() && actions.pick?.(p), 285)
    } else if (tap && e.timeStamp - tap.time < 320 && distance(tap.p, p) < 24) {
      cancel()
      lastDoubleTap = e.timeStamp
      actions.focus(p)
    } else {
      cancel()
      tap = { p, time: e.timeStamp }
      timer = window.setTimeout(() => actions.active() && actions.pick?.(p), 320)
    }
  }, opts)
  canvas.addEventListener('dblclick', e => {
    if (!actions.active() || e.timeStamp - lastDoubleTap < 500) return
    e.stopImmediatePropagation()
    cancel()
    actions.focus(point(e))
  }, opts)
  for (const event of ['pointercancel', 'lostpointercapture'] as const)
    canvas.addEventListener(event, e => held.delete(e.pointerId), opts)
  canvas.addEventListener('contextmenu', e => { if (actions.active()) e.preventDefault() }, opts)
  let gestureScale = 0
  canvas.addEventListener('wheel', e => {
    if (!actions.active()) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (gestureScale) return
    if (e.ctrlKey || e.metaKey || e.altKey || e.deltaMode !== 0) {
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 160 : 1)
      actions.zoom(Math.exp(Math.max(-.45, Math.min(.45, -dy * (e.ctrlKey ? .012 : .0026)))), point(e))
    } else actions.pan(-e.deltaX, -e.deltaY)
  }, { ...opts, passive: false })
  for (const name of ['gesturestart', 'gesturechange', 'gestureend']) {
    canvas.addEventListener(name, event => {
      if (!actions.active() || held.size > 1) return
      const e = event as MouseEvent & { scale: number }
      e.preventDefault()
      e.stopImmediatePropagation()
      if (name === 'gesturechange' && gestureScale && e.scale > 0) actions.zoom(e.scale / gestureScale, point(e))
      gestureScale = name === 'gestureend' ? 0 : e.scale
    }, { ...opts, passive: false })
  }
  const keys: Record<string, () => void> = {
    ArrowLeft: () => actions.rotate(-.15, 0), ArrowRight: () => actions.rotate(.15, 0),
    ArrowUp: () => actions.rotate(0, .12), ArrowDown: () => actions.rotate(0, -.12),
    '+': () => actions.zoom(1.22), '=': () => actions.zoom(1.22), '-': () => actions.zoom(1 / 1.22),
    Home: actions.reset,
  }
  canvas.addEventListener('keydown', e => {
    if (!actions.active()) return
    if (e.shiftKey && e.key.startsWith('Arrow')) {
      actions.pan(e.key === 'ArrowRight' ? -44 : e.key === 'ArrowLeft' ? 44 : 0,
        e.key === 'ArrowDown' ? -44 : e.key === 'ArrowUp' ? 44 : 0)
    } else if (Object.hasOwn(keys, e.key)) keys[e.key]()
    else if (!actions.key?.(e.key)) return
    e.preventDefault()
    e.stopImmediatePropagation()
  }, opts)
  window.addEventListener('atlas-camera', e => {
    if (!actions.active()) return
    e.stopImmediatePropagation()
    const action = (e as CustomEvent).detail
    if (action === 'reset') actions.reset()
    else actions.zoom(action === 'in' ? 1.33 : 1 / 1.33)
  }, opts)
  return () => { cancel(); listener.abort() }
}
