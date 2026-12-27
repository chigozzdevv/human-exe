import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fitSpace } from './space.ts'
import { separate } from './clearance.ts'
import { type Mesh } from 'three'
import { guides, type Registration } from './seeds.ts'
import { trace, type Guide, type Section } from './fit.ts'
import { load, vascular } from './source.ts'
import { wall, type Wall } from './wall.ts'
import { register, reconcile } from './bind.ts'

const renal=process.argv.includes('--renal')
const [out='../data/parameters/vessels',selection]=process.argv.slice(2).filter(arg=>arg!=='--renal')
if(selection && !['female','male'].includes(selection))throw Error('Unknown body reference '+selection)
mkdirSync(out, { recursive:true })
const surfaces = (meshes: Map<string,Mesh>) => new Map([...meshes].filter(([k]) => vascular(k)).map(([k,m]) => [k,wall(m)]))
const pos = (x:number) => Math.round(1000*x)/1000

function refine(edge: Guide, list: Section[], skin: Wall[], transferred?: Section[], original?: Guide) {
  const n = list.length-1
  const positions = edge.curve.getSpacedPoints(n)
  for (const [i,s] of list.entries()) {
    const q = positions[i]
    const end = Math.min(i,n-i)
    if (!s.source && original && transferred && end>0) {
      const other = transferred[Math.round(i*(transferred.length-1)/n)]
      const delta = other.p.clone().sub(original.curve.getPointAt(i/n))
      const t = Math.max(0,1-Math.abs(edge.curve.getTangentAt(i/n).y-original.curve.getTangentAt(i/n).y))
      s.p.addScaledVector(delta,Math.min(1,10/(delta.length()+.001))*t)
      s.r = other.r
    }
    const d = s.p.distanceTo(q)
    if (end === 0) s.p.copy(q)
    else if (d > end*1.65) s.p.lerp(q,1-end*1.65/d)
  }
  for (let pass=0; pass<3; pass++) {
    const points = list.map(s=>s.p.clone())
    for (let i=1; i<n; i++) {
      const mid = points[i-1].clone().lerp(points[i+1],.5)
      list[i].p.lerp(mid, list[i].source && mid.distanceTo(points[i])<.7 ? .16 : .57)
    }
  }
  for (const [i,s] of list.entries()) {
    const guide = positions[i]
    const offset = s.p.clone().sub(guide)
    const d = offset.length()
    if (d>.02) {
      const dir = offset.normalize()
      let distance = d
      for (const w of skin) {
        const hit = w.cast(guide,dir,d+1.8)
        if (hit) distance = Math.min(distance,Math.max(0,hit.distance-2))
      }
      s.p.copy(guide).addScaledVector(dir,distance)
    }
    s.p.set(pos(s.p.x),pos(s.p.y),pos(s.p.z))
    const room = Math.min(...skin.map(w=>w.depth(s.p)))
    s.r = pos(Math.max(.22,Math.min(room*.6, s.r*.84, 9)))
  }
  return list
}

for (const body of ['female','male'] as const) {
  if(selection && selection!==body)continue
  const atlas = guides(body,'explore')
  let master: Section[][] | undefined
  for (const mode of ['explore','playback'] as Registration[]) {
    const film = mode==='playback'
    const ids = film ? [body] : ['anatomy-'+body,'overview-'+body]
    const models = await Promise.all(ids.map(id=>load(id,true)))
    const skin = models.map(p=>wall(p.get(film?'body':'skin')!))
    const sets = models.map(surfaces)
    const branches = film ? guides(body,mode) : atlas
    const sections = branches.map((edge,i) => refine(edge,trace(edge,sets[0],film),skin,master?.[i],film?atlas[i]:undefined))
    const constrain=film?undefined:await fitSpace(sections,branches,models,body)
    separate(sections)
    constrain?.()
    for (const line of sections) for (const s of line) {
      s.p.set(pos(s.p.x),pos(s.p.y),pos(s.p.z))
      s.r=pos(Math.min(s.r,...skin.map(w=>w.depth(s.p)*.55)))
    }
    if (!film) master = sections
    const versions = sets.map(set => branches.map((e,i) => register(e,sections[i],set,film)))
    for (const [i,line] of sections.entries()) reconcile(line, versions.map(set=>set[i]))
    for (const [j,id] of ids.entries()) {
      const fitted = versions[j]
      if(renal){
        const current:typeof fitted=JSON.parse(readFileSync(out+'/'+id+'.json','utf8'))
        if(current.length!==fitted.length)throw Error('Vascular topology changed for '+id)
        for(const [i,row] of fitted.entries()){
          const previous=current[i]
          if(row.from!==previous.from||row.to!==previous.to)throw Error('Vascular branch order changed in '+id)
          if(![row.from,row.to].some(v=>/^(?:renal(?:Return)?|[lr](?:Kidney|Hilum))$/.test(v)))fitted[i]=previous
        }
      }
      const total = (key:'observed'|'length') => fitted.reduce((sum,e)=>sum+e[key],0)
      console.log(id,Math.round(total('observed')),Math.round(total('length')),fitted.filter(e=>e.observed>0).length)
      writeFileSync(out+'/'+id+'.json','[\n'+fitted.map(e=>JSON.stringify(e)).join(',\n')+'\n]\n')
    }
  }
}
