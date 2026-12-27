import { Vector3 } from 'three'
import type { Wall } from './wall.ts'
import type { Guide, Section } from './fit.ts'
import { territory } from './fit.ts'

const axis = new Vector3(1,0,0), vertical = new Vector3(0,1,0)
const round = (x: number) => Math.round(x * 1000) / 1000
const weight = (x: number) => Math.round(x * 1000000) / 1000000

// Opposing wall triangles anchor a station across mesh resolutions.
function measure(p: Vector3, tangent: Vector3, r: number, wall: Wall, precision=weight) {
  if (!wall.box.containsPoint(p)||precision!==weight&&!wall.contains(p)) return
  const across = new Vector3().crossVectors(tangent,Math.abs(tangent.x) > .8 ? vertical : axis).normalize()
  const hits = []
  const reach=precision===weight?Math.max(3,r*3.5):Math.max(32,r*5)
  for (let i = 0; i < 4; i++) {
    const dir = across.clone().applyAxisAngle(tangent, i*Math.PI/4)
    const a = wall.cast(p,dir,reach)
    const b = wall.cast(p,dir.negate(),reach)
    if (!a || !b || Math.min(a.distance,b.distance)<.11) return
    hits.push({a,b, width: a.distance+b.distance})
  }
  const {a,b} = hits.sort((x,y)=> x.width-y.width)[0]
  return [a.facet,precision(a.u),precision(a.v), b.facet,precision(b.u),precision(b.v),precision(a.distance/(a.distance+b.distance))]
}

export function register(edge: Guide, sections: Section[], walls: Map<string,Wall>, film: boolean, preserve=false) {
  const names = territory(edge,film)
  const precise=(x:number)=>Math.round(x*1e11)/1e11
  const rings = sections.map(({p,r,source},i) => {
    const before = sections[Math.max(0,i-1)].p
    const after = sections[Math.min(i+1,sections.length-1)].p
    const tangent = after.clone().sub(before).normalize()
    for (const name of new Set([source,...names])) {
      if (!name || !i || i === sections.length-1 || edge.pool === 'heart' || edge.pool === 'bed') continue
      const pair = measure(p,tangent,r,walls.get(name)!,preserve?precise:weight)
      if (pair) return [round(r), names.indexOf(name), ...pair]
    }
    return [round(r), -1, ...p.toArray().map(preserve?precise:round)]
  })
  if (!preserve) for (const [i,ring] of rings.entries()) {
    const key = names[ring[1]]
    if (key) ring[0] = Math.min(ring[0],.76*walls.get(key)!.depth(sections[i].p))
    else ring[0] = Math.min(ring[0],2.6)
  }
  const native: number[] = []
  let length = 0, observed = 0
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i-1], b = sections[i]
    const ds = a.p.distanceTo(b.p)
    const group = rings[i][1]
    let enclosed = false
    if (group >= 0 && group === rings[i-1][1]) {
      const wall = walls.get(names[group])!
      // Half a sample step bounds clearance between samples by the distance function’s Lipschitz property.
      const count = Math.ceil(ds/(preserve?.11:.24))
      const q = new Vector3()
      let gap = Infinity
      for (let j=0;j<=count;j++) {
        const depth=wall.depth(q.lerpVectors(a.p,b.p,j/count))
        const radius=preserve?a.r+(b.r-a.r)*j/count:0
        gap=Math.min(gap,depth-radius)
      }
      gap -= ds/(2*count)+.01
      if (preserve && gap>=Math.abs(b.r-a.r)/(2*count))enclosed=true
      if (!preserve && gap>.12) {
        rings[i][0] = Math.min(rings[i][0], gap)
        rings[i-1][0] = Math.min(rings[i-1][0], gap)
        enclosed = true
      }
    }
    native.push(enclosed ? group : -1)
    if (enclosed) observed += ds
    length += ds
  }
  return { from:edge.from, to:edge.to, names, rings, native, length:round(length), observed:round(observed), volume:0 }
}

export function reconcile(sections: Section[], versions: ReturnType<typeof register>[]) {
  const radii = sections.map((_,i)=>Math.min(...versions.map(v=>v.rings[i][0])))
  for (const direction of [1,-1]) {
    for (let j=1;j<radii.length;j++) {
      const i = direction===1 ? j : radii.length-1-j
      const last = i-direction
      const ds = sections[i].p.distanceTo(sections[last].p)
      radii[i] = Math.min(radii[i],radii[last]+.076*ds)
    }
  }
  let volume = 0
  for (let i=0;i<sections.length;i++) {
    const s = round(radii[i])
    for (const version of versions) version.rings[i][0]=s
    if (!i) continue
    const r = round(radii[i-1])
    volume += Math.PI * sections[i-1].p.distanceTo(sections[i].p) * (r*r+r*s+s*s) / 3000
  }
  for (const version of versions) version.volume=round(volume)
}
