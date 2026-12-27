import type { Player } from '#player'
import { gestures, type Point } from '../viewer/gestures.ts'

export function controls(canvas: HTMLCanvasElement, player: () => Player, redraw: () => void,
  enabled: () => boolean, subjectAt: (p: Point) => { x: number, y: number, zoom: number } | undefined) {
  let anchor: Point | undefined
  let last: Player | undefined
  const height = () => Math.max(1, canvas.clientHeight)
  return gestures(canvas, {
    active: () => enabled() && !canvas.hidden && canvas.style.visibility !== 'hidden',
    rotate(yaw, pitch) { anchor = undefined; player().orbit(yaw, pitch, 1); redraw() },
    pan(x, y) { anchor = undefined; player().orbit(0, 0, 1, x / height(), y / height()); redraw() },
    zoom(factor, p) {
      const current = player()
      anchor = p ?? (current === last ? anchor : undefined)
      last = current
      current.orbit(0, 0, factor, 0, 0, (anchor?.x ?? 0) / height(), (anchor?.y ?? 0) / height())
      redraw()
    },
    focus(p) {
      anchor = undefined
      const target = subjectAt(p) ?? { ...p, zoom: 2 }
      const current = player()
      current.bookmark()
      current.orbit(0, 0, 1, -target.x / height(), -target.y / height())
      current.orbit(0, 0, target.zoom)
      redraw()
    },
    reset() { anchor = undefined; player().reset(); redraw() },
  })
}
