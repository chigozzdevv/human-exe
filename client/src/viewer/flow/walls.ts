import { surfaceNormals } from '../normals.ts'
import { renalBed,type Lumen } from '../renal/connection.ts'
import { attachMuscles } from '../muscle/connection.ts'
import { BufferAttribute, BufferGeometry, Float32BufferAttribute, Mesh, Uint8BufferAttribute, Vector3 } from 'three'
import { extend,type AcinarSite,type AcinarConnection } from '../chest/connection.ts'
import type { IntestinalBed } from '../gut/mesentery.ts'
import { palette, type Exchange } from './palette.ts'
import type { PulmonaryRoutes } from './lobes.ts'
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js'

export type WallRegion = {
  first:number
  count:number
  length:number
  id:string
  label?:string
  restored:boolean
  reconstructed:boolean
  vein:boolean
}
export type Station = { p: Vector3, radius: number, wall?:WallRegion }

export function wallAt(mesh:Mesh,index:number){
  const regions:WallRegion[]|undefined=mesh.geometry.userData.regions
  if(!regions?.length)return
  let a=0,b=regions.length
  while(b>a+1){
    const m=(a+b)>>1
    if(regions[m].first<=index)a=m
    else b=m
  }
  const part=regions[a]
  if(index>=part.first&&index<part.first+part.count)return part
}
export type Channel = { from: string, to: string, stations: Station[], native: number[], names: string[] }
type Port = { branch: number, start: boolean, dir: Vector3, span: number, r: number }
const x = new Vector3(1,0,0), y = new Vector3(0,1,0)

// A shared setback places each rim behind the planes of the other openings.
function junction(links:Port[]){
  const angles=links.map(p=>Math.min(...links.filter(q=>q!==p).map(q=>p.dir.angleTo(q.dir))))
  const slope=angles.map(a=>Math.tan(Math.min(1.16,.463*a)))
  // Keep an unbranched bend inside the sphere shared by its two fitted cross sections.
  if(links.length===2){
    const bend=Math.min(...links.map(p=>Math.min(p.r,.64*p.span)))
    const offset=bend/Math.hypot(1,slope[0])
    return slope.map(s=>({offset,width:s*offset}))
  }
  const reach=Math.max(...links.map((p,i)=>p.r/slope[i]))
  const offset=Math.min(reach,...links.map(p=>.52*p.span))
  return links.map((p,i)=>({offset,width:Math.min(p.r,offset*slope[i])}))
}

type LimbData={body:Parameters<typeof attachMuscles>[0],bounds:Parameters<typeof attachMuscles>[1],branches:Parameters<typeof attachMuscles>[2]['branches']}

export function walls(parts: Map<string, Mesh>, main: Channel[],beds=new Map<number,PulmonaryRoutes>(),mesentery?:IntestinalBed,lungs:AcinarSite[]=[],limbs?:LimbData) {
  const channels=main.slice()
  const owners=main.map((_,i)=>i)
  const exchange:Exchange[]=[]
  for(const [parent,bed]of beds)for(const [i,path] of bed.built.entries()){
    exchange.push({index:channels.length,parent,phase:bed.stretches[i].map(v=>v.time)})
    channels.push(path)
    owners.push(parent)
  }
  const firstLobule=channels.length
  if(mesentery){
    channels[mesentery.index]=mesentery.upstream
    for(const path of mesentery.links){
      channels.push(path)
      owners.push(mesentery.index)
    }
  }
  const resolution=channels.map((c,i)=>{
    if(i>=firstLobule)return c.to==='gut'||c.from==='intestinal'?12:8
    if(i>=main.length)return 6
    return c.to==='intestinal'||c.to==='gut'||c.from==='gut'?32:10
  })
  const nephron:Lumen|undefined=limbs?parts.get('kidney_l')?.geometry.userData.glomerulus:undefined
  const registered=main.map(b=>!!nephron&&b.from.endsWith('Kidney'))
  const vertices: Vector3[] = []
  const sections = channels.map(c => c.stations.map(()=> [] as number[]))
  const cells: number[] = [], labels: number[] = []
  const additions = new Map<string, number[]>()
  const ports = new Map<string, Port[]>()
  const starts: number[][] = [], ends: number[][] = []
  function face(a: number, b: number, c: number, branch: number, repair: boolean) {
    cells.push(a,b,c)
    labels.push(owners[branch])
    if (repair && !registered[branch] && (branch<main.length||branch>=firstLobule)) {
      const owner = channels[branch].names[0]
      if (!additions.has(owner)) additions.set(owner,[])
      additions.get(owner)!.push(a,b,c)
    }
  }
  function ring(center: Vector3, tangent: Vector3, radius: number, sides:number, initial?: Vector3) {
    const normal = initial ?? (Math.abs(tangent.x) > .8 ? y : x)
    const u = normal.clone().addScaledVector(tangent,-normal.dot(tangent)).normalize()
    const v = new Vector3().crossVectors(tangent,u)
    return Array.from({ length:sides }, (_,i) => {
      const t = 2*Math.PI*i/sides
      return vertices.push(center.clone().addScaledVector(u,radius*Math.cos(t)).addScaledVector(v,radius*Math.sin(t))) - 1
    })
  }
  for (const [branch,channel] of channels.entries()) {
    const s = channel.stations
    for (const start of [true,false]) {
      const name = start ? channel.from : channel.to
      const a = start ? s[0] : s.at(-1)!
      const b = start ? s[1] : s.at(-2)!
      const dir = b.p.clone().sub(a.p)
      const span = dir.length()
      if (!ports.has(name)) ports.set(name,[])
      ports.get(name)!.push({branch,start,span,dir:dir.normalize(),r:a.radius})
    }
  }

  // Omitting the caps lets the neighbouring walls share the junction rim.
  for (const [name,links] of ports) {
    const first = links[0]
    const center = channels[first.branch].stations[first.start ? 0 : channels[first.branch].stations.length-1].p
    if (links.length<2) throw Error('Isolated junction ' + name)
    const radius = Math.min(...links.map(p=>Math.min(p.span*(p.branch>=firstLobule?.72:p.branch<main.length?.64:.35),p.r)))
    const points = new Map<Vector3,number>()
    const opening = new Map<number,number>()
    const intestinal=!!mesentery&&links.some(p=>p.branch>=firstLobule)
    const endsAt=links.every(p=>p.branch<main.length)?junction(links):undefined
    const limits = links.map((port,k) => {
      const { dir,start,branch } = port
      const other = links.filter(p=>p!==port)
      const separation = Math.min(...other.map(p=>dir.angleTo(p.dir)))
      if (separation<.001 || radius<1e-7) throw Error('Degenerate junction ' + name)
      const collecting=branch<main.length||start&&channels[branch].to==='gut'||!start&&channels[branch].from==='intestinal'
      const angle=collecting&&intestinal?Math.min(1.483,separation-.37):Math.min(.99,separation*.43)
      const setback=endsAt?.[k].offset??radius*Math.cos(angle)
      const width=endsAt?.[k].width??radius*Math.sin(angle)
      const end = center.clone().addScaledVector(dir,setback)
      const rim = ring(end,dir,width,resolution[branch])
      for (const i of rim) {
        points.set(vertices[i],i)
        opening.set(i,k)
      }
      sections[branch][start ? 0 : sections[branch].length-1].push(...rim)
      if (start) starts[branch] = rim
      else ends[branch] = rim.reverse()
      return setback/radius
    })
    const grid=intestinal?links.some(p=>p.branch<main.length)?5:2:1
    for (let a=-grid;a<=grid;a++) for(let b=-grid;b<=grid;b++) for(let c=-grid;c<=grid;c++) {
      if (Math.max(Math.abs(a),Math.abs(b),Math.abs(c))!==grid) continue
      const d = new Vector3(a,b,c).normalize()
      if (links.some((p,k)=>p.dir.dot(d) >= limits[k]-.04)) continue
      const v = center.clone().addScaledVector(d,radius)
      points.set(v,-1)
    }
    const hull = new ConvexHull().setFromPoints([...points.keys()])
    function vertex(p:Vector3) {
      const i=points.get(p)!
      if(i>=0)return i
      const index=vertices.push(p)-1
      points.set(p,index)
      sections[first.branch][first.start ? 0 : sections[first.branch].length-1].push(index)
      return index
    }
    for (const f of hull.faces) {
      const [a,b,c] = [0,1,2].map(k=>vertex(f.getEdge(k).head().point))
      const owner = opening.get(a)
      if (owner != null && owner===opening.get(b) && owner===opening.get(c)) continue
      face(a,b,c,links[owner ?? opening.get(b) ?? opening.get(c) ?? 0].branch,true)
    }
  }

  for (const [branch,channel] of channels.entries()) {
    const s = channel.stations
    const sides=resolution[branch]
    const openings=lungs.find(s=>s.branch===branch)?.ports
    let previous = starts[branch]
    for (let i=1; i<s.length; i++) {
      const here = s[i]
      const after=s[Math.min(s.length-1,i+1)].p
      const pulmonary=branch>=main.length&&branch<firstLobule
      const tangent=pulmonary&&i<s.length-1
        ?here.p.clone().sub(s[i-1].p).normalize().add(after.clone().sub(here.p).normalize()).normalize()
        :after.clone().sub(s[i-1].p).normalize()
      const normal = vertices[previous[0]].clone().sub(vertices[previous[sides/2]]).normalize()
      let next = i===s.length-1 ? ends[branch] : ring(here.p,tangent,here.radius,sides,normal)
      if (i===s.length-1) {
        let offset=0
        for (let j=1;j<sides;j++) {
          if (normal.dot(vertices[next[j]]) > normal.dot(vertices[next[offset]])) offset=j
        }
        next=next.slice(offset).concat(next.slice(0,offset))
      }
      if (i < s.length-1) sections[branch][i].push(...next)
      const repair = channel.native[i-1] < 0
      const gap=openings&&(openings[0].open(vertices,i-1,previous,next)??openings[1].open(vertices,i-1,previous,next))
      for (let j=0;j<sides;j++) {
        if(j===gap)continue
        const k = (j+1)%sides
        face(previous[j],previous[k],next[k],branch,repair)
        face(previous[j],next[k],next[j],branch,repair)
      }
      previous=next
    }
  }

  if(mesentery){
    const {index,links,fork}=mesentery
    const rings=sections[index]
    rings.push([],[])
    for(const [i,stations]of sections.splice(firstLobule).entries()){
      for(const [j,ring]of stations.entries()){
        const phase=links[i].stations[j].at
        rings[fork+Math.round(2*phase)].push(...ring)
      }
    }
  }
  const acini=new Map<number,AcinarConnection>()
  for(const tap of lungs){
    const unit=extend(tap,{points:vertices,index:cells},labels)
    acini.set(tap.branch,unit)
    exchange.push({index:sections.length,parent:tap.branch,phase:unit.phase})
    sections.push(unit.rows)
  }
  const muscles=limbs?attachMuscles(limbs.body,limbs.bounds,{
    wall:{points:vertices,index:cells},labels,branches:limbs.branches,sections,
  }):[]
  for(const unit of muscles){
    exchange.push({index:sections.length,parent:unit.bed.index,phase:unit.phase})
    sections.push(unit.rows)
  }
  const kidneys=nephron&&limbs?(['r','l'] as const).map(side=>renalBed(limbs.body,side,nephron,{
    wall:{points:vertices,index:cells},labels,branches:limbs.branches,sections,
  })):[]
  for(const unit of kidneys){
    const parent=unit.bed.index
    exchange.push({index:sections.length,parent,phase:unit.phase})
    sections.push(unit.rows)
    const channel=main[parent]
    if(channel.native.some(t=>t>=0))throw Error('Unexpected native renal link')
    const repair=additions.get(channel.names[0])!
    for(let i=0;i<labels.length;i++)if(labels[i]===parent)
      repair.push(cells[3*i],cells[3*i+1],cells[3*i+2])
  }
  const supply=new Uint8Array(vertices.length)
  for(const [i,b] of main.entries()){
    const name=b.names[0]
    const owner=parts.get(name)!
    if(!owner.geometry.hasAttribute('supply'))continue
    const rich=name==='pulmonary_vessels'?b.to==='la':name==='coronary_arteries'?b.to==='coronary':!name.startsWith('ve')
    if(rich)for(const ring of sections[i])for(const v of ring)supply[v]=1
  }
  const repairs: Mesh[] = []
  for (const [name,indices] of additions) {
    const owner = parts.get(name)!
    const inverse = owner.matrixWorld.clone().invert()
    const ids = new Map<number,number>()
    const position: number[] = []
    const geometry = new BufferGeometry()
    geometry.setIndex(indices.map(i => {
      if (!ids.has(i)) {
        ids.set(i,ids.size)
        vertices[i].clone().applyMatrix4(inverse).toArray(position,position.length)
      }
      return ids.get(i)!
    }))
    geometry.setAttribute('position',new Float32BufferAttribute(position,3))
    if(owner.geometry.hasAttribute('supply'))geometry.setAttribute('supply',new Uint8BufferAttribute([...ids.keys()].map(i=>supply[i]),1))
    surfaceNormals(geometry)
    const graft = new Mesh(geometry,owner.material)
    graft.name = name
    graft.renderOrder = owner.renderOrder
    owner.add(graft)
    graft.updateMatrixWorld()
    repairs.push(graft)
  }
  const geometry = new BufferGeometry()
  geometry.setIndex(cells)
  const positions=new Float32Array(vertices.length*3)
  for(let i=0;i<vertices.length;i++)vertices[i].toArray(positions,i*3)
  geometry.setAttribute('position',new BufferAttribute(positions,3))
  surfaceNormals(geometry)
  const flow=palette(sections,main.length,exchange,vertices.length)
  geometry.setAttribute('currentAddress',flow.address)
  const respiratory=new Uint8Array(vertices.length)
  const airSites=Array.from(acini.values(),({capillaries,last,tap},i)=>{
    respiratory.fill(i+1,capillaries,last)
    return tap.site
  })
  geometry.setAttribute('respiratory',new Uint8BufferAttribute(respiratory,1))
  const fluid = new Mesh(geometry,repairs[0].material)
  return { fluid, sections, ...flow, labels, repairs, beds, acini, muscles, kidneys, airSites, mesentery, dispose() {
    flow.texture.dispose()
    geometry.dispose()
    for (const m of repairs) { m.removeFromParent(); m.geometry.dispose() }
  } }
}
