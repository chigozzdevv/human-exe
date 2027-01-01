import type { Vector3 } from 'three'
import type { Section } from './fit.ts'

type Span = { branch: number, index: number, a: Section, b: Section }
const clamp = (x: number) => Math.max(0,Math.min(x,1))

export function segmentGap(start:Vector3,end:Vector3,other:Vector3,tip:Vector3) {
  const a = end.clone().sub(start), b = tip.clone().sub(other)
  const w = start.clone().sub(other)
  const aa = a.lengthSq(), bb = b.lengthSq(), ab = a.dot(b), aw = a.dot(w), bw = b.dot(w)
  const det = aa*bb-ab*ab
  let t = det>1e-9 ? clamp((ab*bw-bb*aw)/det) : 0
  const s = clamp((bw+ab*t)/bb)
  t = clamp((ab*s-aw)/aa)
  return w.addScaledVector(a,t).addScaledVector(b,-s)
}

function distance(u: Span, v: Span) {
  return segmentGap(u.a.p,u.b.p,v.a.p,v.b.p)
}

export function separate(lines: Section[][]) {
  const spans = lines.flatMap((line,branch) => line.slice(1).map((b,index)=>({ branch,index,a:line[index],b })))
  const pairs: [Span,Span][] = []
  const grid = new Map<number,Span[]>()
  const key = (x:number,y:number,z:number) => x + y*500 + z*250000
  for (const a of spans) {
    const [x,y,z] = a.a.p.toArray().map(v=>Math.floor(v/24))
    for(let i=x-1;i<=x+1;i++) for(let j=y-1;j<=y+1;j++) for(let k=z-1;k<=z+1;k++) {
      for (const b of grid.get(key(i,j,k)) ?? []) {
        if (a.branch===b.branch && Math.abs(a.index-b.index)<7) continue
        if (a.a.p.distanceToSquared(b.a.p)>576) continue
        if ([a.a,a.b].some(v=>v.p.equals(b.a.p)||v.p.equals(b.b.p))) continue
        pairs.push([a,b])
      }
    }
    const bin = key(x,y,z)
    if (!grid.has(bin)) grid.set(bin,[])
    grid.get(bin)!.push(a)
  }

  // Move reconstructed spans first and preserve shared junctions.
  for (let pass=0;pass<7;pass++) {
    for (const [a,b] of pairs) {
      if (a.a.p.distanceToSquared(b.a.p)>80) continue
      const delta = distance(a,b), d = delta.length()
      if (d>=1.55 || d<1e-6) continue
      const shift = (.80-d*.5)/d
      for (const span of [a,b]) {
        const line = lines[span.branch]
        const scale = (span===a?1:-1)*shift
        for (let i=Math.max(1,span.index-2);i<=Math.min(line.length-2,span.index+3);i++) {
          const s=line[i]
          s.p.addScaledVector(delta,scale*(s.source ? .25 : 1)*Math.exp(-.36*(i-span.index-.5)**2))
        }
      }
    }
  }
  for (const [a,b] of pairs) {
    const d = Math.max(.045,distance(a,b).length()*.448)
    for (const s of [a.a,a.b,b.a,b.b]) s.r=Math.min(s.r,d)
  }
  for (const line of lines) for (let i=1;i<line.length-1;i++) {
    const s = line[i]
    const a = s.p.clone().sub(line[i-1].p), b = line[i+1].p.clone().sub(s.p)
    const angle = a.angleTo(b)
    s.r=Math.min(s.r,.34*Math.min(a.length(),b.length())/Math.max(.001,Math.sin(angle*.5)))
  }
}
