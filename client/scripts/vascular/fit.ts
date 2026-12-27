import { Vector3, type CatmullRomCurve3 } from 'three'
import type { Edge } from './source.ts'
import type { Wall } from './wall.ts'

export function territory({ from, to, pool }: Edge, film: boolean): string[] {
  if (film) {
    if (['gut','portal','splenic'].includes(from)) return ['portal']
    return ['circulation']
  }
  const side = /^[lr][A-Z]/.test(from) ? from[0] : to[0]
  if (pool === 'pulmonary' || from === 'rv' || to === 'la') return ['pulmonary_vessels']
  if (from === 'ra') return ['vena_cava_superior']
  if (from === 'la') return ['aorta']
  if (from === 'sinus' || to === 'sinus' || to === 'coronary') return ['coronary_arteries']
  if (to.endsWith('Carotid')) return ['carotid_' + side]
  if (to.endsWith('Brain') || to.endsWith('Drain')) return ['arteries_head']
  if (to === 'basilar') return ['arteries_thorax','arteries_head']
  if (to.endsWith('Sub') || to === 'brachio') return ['arteries_thorax']
  if (to.endsWith('Hand')) return ['arteries_arm_' + side,'arteries_thorax']
  if (to.endsWith('Palm')) return ['veins_arm_' + side,'arteries_arm_' + side]
  if (from.endsWith('Palm')) return ['veins_arm_' + side,'veins_thorax']
  if (to.endsWith('Confluence') || to === 'svc') return ['veins_thorax']
  if (from === 'svc') return ['vena_cava_superior']
  if (to.endsWith('Foot')) return ['arteries_leg_' + side,'arteries_pelvis']
  if (to.endsWith('Ankle')) return ['veins_leg_' + side,'arteries_leg_' + side]
  if (from.endsWith('Ankle')) return ['veins_leg_' + side,'veins_pelvis']
  if (['ivc','renalReturn','iliacReturn'].includes(from)) return ['vena_cava_inferior']
  if (['portal','hepatic','gut','splenic','liver'].includes(from) || to === 'renalReturn') return ['veins_abdomen']
  if (['bowel','spleen','splenic','gut','liver'].includes(to) || /Kidney|Hilum/.test(to)) return ['arteries_abdomen']
  return ['aorta']
}

type Sample = { center: Vector3, r: number, name: string }
type Step = Sample & { row: number, score: number, previous?: Step }
export type Section = { p: Vector3, r: number, source: string }
export type Guide = Edge & { curve: CatmullRomCurve3 }

// Penalise branch changes more heavily than missing contours.
export function trace(edge: Guide, walls: Map<string, Wall>, film: boolean) {
  const keys = territory(edge, film)
  const length = edge.curve.getLength()
  const n = Math.max(2, Math.ceil(length / 2.9))
  const step = length / n
  const points = edge.curve.getSpacedPoints(n)
  const exchange = edge.pool === 'bed' || edge.to.endsWith('Alveoli')
  const radius = exchange ? 1.4 : Math.min(5, .9 + 6 * Math.sqrt(edge.flow / 5800))
  const reach = Math.min(film ? 21 : 33, length * .27 + 4)
  const carotid = !film && edge.to.endsWith('Carotid')
  const vertical = carotid || (!film && length > 400)
  const rows: Step[][] = []
  let best: Step | undefined
  const usable = edge.pool !== 'heart' && !exchange && !edge.from.endsWith('Drain')
  for (let i = 0; i <= n; i++) {
    rows.push([])
    if (!usable) continue
    const q = points[i]
    const tangent = edge.curve.getTangentAt(i/n)
    const normal = vertical && Math.abs(tangent.y) > .7 ? new Vector3(0,1,0) : tangent
    for (const name of keys) {
      const wall = walls.get(name)!
      if (wall.box.distanceToPoint(q) > reach) continue
      for (const {center,r,roundness} of wall.sections(q,normal,reach)) {
        const offset = q.distanceTo(center)
        if (offset > reach || r < .45 || r > radius * 3.4) continue
        const merit = 2.4 + roundness + Math.min(1.5,r/radius) - 1.85*offset/reach - Math.abs(Math.log(r/radius))*.5
        let previous: Step | undefined, score = merit - offset/4
        for (let j = i-1; j >= Math.max(0,i-16); j--) {
          const span = step*(i-j)
          for (const last of rows[j]) {
            const distance = last.center.distanceTo(center)
            if (distance < span*.18 || distance > span*1.7+.5) continue
            const drift = center.clone().sub(last.center).sub(q).add(points[j]).length()
            const proposal = last.score + merit - drift*1.6/Math.sqrt(i-j) - Math.abs(r-last.r)*1.1
            if (proposal > score) { score = proposal; previous = last }
          }
        }
        if (best && i-best.row > 16) {
          const proposal = best.score + merit - center.clone().sub(best.center).sub(q).add(points[best.row]).length()*.23
          if (proposal > score) { score = proposal; previous = best }
        }
        rows[i].push({ center, r, name, row:i, score, previous })
      }
    }
    for (const c of rows[i]) if (!best || c.score > best.score) best = c
  }
  const anchors = new Map<number, Step>()
  for (let s = best; s; s = s.previous) anchors.set(s.row,s)
  const samples: Section[] = []
  let left = 0, right = 0
  for (let i = 0; i <= n; i++) {
    const a = anchors.get(i)
    if (a) left = i
    if (right <= i) {
      right = i+1
      while (right < n && !anchors.has(right)) right++
    }
    const start = anchors.get(left), end = anchors.get(right)
    const mix = Math.min(1,(i-left)/(right-left))
    const p = points[i].clone()
    if (start) p.addScaledVector(start.center.clone().sub(points[left]),1-mix)
    if (end) p.addScaledVector(end.center.clone().sub(points[right]),mix)
    const r = a?.r ?? (start?.r ?? radius)*(1-mix) + (end?.r ?? radius)*mix
    samples.push({ p, r, source:a?.name ?? '' })
  }
  return samples
}
