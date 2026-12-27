import type { Body, Frame } from '#player'
import type { Lens, Subject, Tour } from '../player/experience.ts'

function blend(a: Lens, b: Lens, weight: number): Lens {
  const t = weight * weight * (3 - 2 * weight)
  return a.map((v, i) => i === 3 ? v * (b[i] / v) ** t : v + (b[i] - v) * t) as Lens
}

export function tourCamera(tour: Tour) {
  function target(body: Body, name: string): Lens {
    const pose = tour.targets[body]?.[name] ?? tour.targets[name]
    if (!Array.isArray(pose) || pose.length !== 6 || !pose.every(Number.isFinite) || pose[3] <= 0)
      throw RangeError('Invalid camera target ' + name)
    return pose as Lens
  }

  for (const [id, view] of Object.entries(tour.views)) {
    if (!tour.subjects[view.subject] || !tour.explanations[view.explanation])
      throw RangeError('Missing subject or explanation for ' + id)
    const { from, to, start = 0, stop = 1 } = view.camera
    if (!(0 <= start && start < stop && stop <= 1)) throw RangeError('Invalid camera interval for ' + id)
    for (const body of tour.references) {
      target(body, from)
      if (to) target(body, to)
      if (view.camera.fixed) target(body, view.camera.fixed)
    }
  }

  function lens({ body, view, progress, inspecting }: Frame, reduced = false): Lens {
    const move = tour.views[view]?.camera
    if (!move) throw RangeError('Unknown camera view ' + view)
    const { from, to, start = 0, stop = 1, arc, zoom, yaw, pitch } = move
    const a = target(body, from)
    const fixed = reduced || inspecting
    const t = fixed ? 0 : progress
    if (fixed && move.fixed) return target(body, move.fixed)
    if (zoom) return blend(a, [a[0], a[1], a[2], zoom, yaw ?? a[4], pitch ?? a[5]], t)
    if (!to) return a
    const pose = blend(a, target(body, to), Math.max(0, Math.min(1, (t - start) / (stop - start))))
    if (arc) pose[3] += Math.sin(Math.PI * t) * arc
    return pose
  }
  function subject({ view, body }: Pick<Frame, 'body' | 'view'>): Subject {
    const target = tour.subjects[tour.views[view].subject]
    return target.asset === 'atlas' ? { ...target, asset: body } : target
  }
  function highlight(view: string, part: string) {
    return tour.views[view]?.highlight.includes(part) ?? false
  }
  return { lens, subject, highlight }
}
