import { Vector3,type BufferGeometry,type CatmullRomCurve3 } from 'three'
import { deadSpace } from '../../simulation/respiration.ts'
import { seed,fraction } from '../flow/particles.ts'
import { throatRadius } from './aerosol.ts'
import { socketTime } from './bifurcation.ts'
import { bronchiolePoint,type Branch } from './branches.ts'
import type { Airway } from './fit.ts'

type Duct=ReturnType<typeof import('./bronchus.ts').respiratoryDuct>
type Lung={branches:Branch[],airway:Airway,volume:number,duct:Duct}
const acinarShare=1/30000
type Zone='mouth'|'trachea'|'bronchus'|'bronchiole'|'duct'
type Ring={p:Vector3,r:number,limit:number}
type Section={
  from:Ring,to:Ring,zone:Zone,limit:number,previous?:Section,
  ml:number,share:number,start:number,end:number
}
type Terminal={last:Section,root:Airway,branch:Branch|null,share:number,until:number}

export function volume(g:BufferGeometry){
  const pos=g.attributes.position,index=g.index!.array
  const a=new Vector3(),b=new Vector3(),c=new Vector3()
  const origin=a.fromBufferAttribute(pos,index[0]).clone()
  let sum=0
  for(let i=0;i<index.length;i+=3){
    a.fromBufferAttribute(pos,index[i]).sub(origin)
    b.fromBufferAttribute(pos,index[i+1]).sub(origin)
    c.fromBufferAttribute(pos,index[i+2]).sub(origin)
    sum+=a.dot(b.cross(c))
  }
  return Math.abs(sum)*1e6/6
}

export function junctions(branches:Branch[]){
  const rows=branches.map(b=>{
    const inlet=socketTime(b,false),outlet=socketTime(b,true)
    const start=bronchiolePoint(b,inlet,new Vector3()),end=bronchiolePoint(b,outlet,new Vector3())
    return {inlet,outlet,start,end,center:end.clone(),count:1}
  })
  for(const [i,b] of branches.entries())if(b.parent>=0){
    const fork=rows[b.parent]
    fork.center.add(rows[i].start)
    fork.count++
  }
  for(const row of rows)row.center.divideScalar(row.count)
  return rows
}

function progress({from,to,start,end}:Section,ml:number){
  const t=Math.min(1,Math.max(0,(ml-start)/(end-start)))
  const a=from.r,b=to.r
  const r=Math.cbrt((1-t)*a*a*a+t*b*b*b)
  return t*(a*a+a*b+b*b)/(a*a+a*r+r*r)
}

function along(s:Section,at:number,p:Vector3,offset?:Vector3){
  const {from,to}=s
  const u=progress(s,at)
  const radius=from.r+(to.r-from.r)*u
  p.lerpVectors(from.p,to.p,u)
  if(offset)p.addScaledVector(offset,Math.min(radius*.61,from.limit+(to.limit-from.limit)*u))
  return radius
}

function trail(terminal:Terminal){
  const parts:Section[]=[]
  for(let s:Section|undefined=terminal.last;s;s=s.previous)parts.push(s)
  parts.reverse()
  function section(at:number){
    let i=0,j=parts.length-1
    while(i<j){
      const k=(i+j)>>1
      if(parts[k].end<at)i=k+1
      else j=k
    }
    return parts[i]
  }
  function sample(at:number,p:Vector3){return along(section(at),at,p)}
  return {terminal,section,sample,capacity:terminal.last.end}
}

function ductStream(links:Section[],terminal:Terminal){
  const start=links[0].start,span=terminal.last.end-start
  function distance(ml:number){
    let lo=0,hi=links.length-1
    while(lo<hi){
      const m=(lo+hi)>>1
      if(links[m].end<ml)lo=m+1
      else hi=m
    }
    return (lo+progress(links[lo],ml))/links.length
  }
  function advance(id:number,volume:number){
    const u=fraction(seed(id)+(volume-start)/span)
    return distance(start+span*u)
  }
  return {advance,start,span,terminal,distance}
}

export function ventilation(upper:CatmullRomCurve3,routes:Airway[],common:number,clearance:number[][],lungs:Lung[]){
  const sections:Section[]=[]
  const terminals:Terminal[]=[]
  const outlets=new Map<Airway,Section>(),mouth={p:upper.getPointAt(0),r:throatRadius(0),limit:Infinity}
  let capacity=0
  function add(previous:Section|undefined,p:Vector3,r:number,zone:Zone,limit:number){
    const from=previous?.to??mouth
    const a=from.r
    const ml=Math.PI*1e6*from.p.distanceTo(p)*(a*a+a*r+r*r)/3
    if(!(ml>0&&r>0&&limit>0))throw Error('Invalid airway interval')
    from.limit=Math.min(from.limit,limit)
    const section={from,to:{p,r,limit},zone,limit,previous,ml,share:0,start:0,end:0}
    capacity+=ml
    sections.push(section)
    return section
  }
  let neck:Section|undefined
  for(let i=1;i<=96;i++){
    const u=i/96,r=throatRadius(u)
    neck=add(neck,i===96?upper.points.at(-1)!:upper.getPointAt(u),r,'mouth',r*(u>.94?.066:.54))
  }
  const tree=new Map<string,Section>()
  let fork:Section|undefined
  for(const [j,route] of routes.entries()){
    let parent=neck!
    const {markers,radius}=route
    if(clearance[j]?.length!==markers.length||!parent.to.p.equals(markers[0]))throw Error('Invalid airway registration')
    for(let i=1;i<markers.length;i++){
      const p=markers[i],key=p.toArray().join('/')
      if(!tree.has(key)){
        const gap=clearance[j][i]*1e-6
        const areaRadius=Math.min(radius[i],gap*1.19)
        tree.set(key,add(parent,p,areaRadius,i<common?'trachea':'bronchus',.69*gap))
      }
      const link=tree.get(key)!
      if(link.previous!==parent)throw Error('Conflicting airway parents')
      parent=link
      if(i===common-1)fork=link
    }
    outlets.set(route,parent)
  }
  if(!fork)throw Error('Missing carina')
  const total=lungs.reduce((sum,lung)=>sum+lung.volume,0)
  let sum=0
  const ducts=lungs.map(({airway,volume,branches,duct})=>{
    const rows=junctions(branches)
    const weight=(volume/total-acinarShare)/branches.filter(b=>b.terminal).length
    const ends:Section[]=[]
    for(const [i,b]of branches.entries()){
      const {start,end,center,inlet,outlet}=rows[i]
      const first=b.parent<0
      let parent=first?outlets.get(b.root)!:ends[b.parent]
      function append(p:Vector3,r:number){
        parent=add(parent,p,r,'bronchiole',.145*Math.min(parent.to.r,r,b.tip))
      }
      if(first)for(let j=1;j<=3;j++){
        const t=inlet*j/4
        append(bronchiolePoint(b,t,new Vector3()),b.radius+(b.tip-b.radius)*t)
      }
      append(start,b.radius)
      for(let j=1;j<4;j++){
        const t=inlet+(outlet-inlet)*j/4
        append(bronchiolePoint(b,t,new Vector3()),b.radius+(b.tip-b.radius)*t)
      }
      append(end,b.tip)
      if(!b.terminal)append(center,b.tip)
      ends.push(parent)
      if(b.terminal){
        sum+=weight
        parent.share=weight
        terminals.push({last:parent,root:b.root,branch:b,share:weight,until:sum})
      }
    }
    const links:Section[]=[]
    let last=outlets.get(airway)!
    const n=Math.ceil(duct.distal.getLength()/.000035)
    for(let j=1;j<=n;j++){
      const t=j/n,radius=duct.radius(t)
      last=add(last,duct.distal.getPointAt(t),radius,'duct',.48*radius)
      links.push(last)
    }
    sum+=acinarShare
    last.share=acinarShare
    const terminal={last,root:airway,branch:null,share:acinarShare,until:sum}
    terminals.push(terminal)
    return ()=>ductStream(links,terminal)
  })
  // Each parent carries the sum of its terminal shares, and those shares determine how far one breath travels.
  for(let i=sections.length-1;i>=0;i--){
    const s=sections[i]
    if(s.previous)s.previous.share+=s.share
  }
  if(Math.abs(sum-1)>1e-8||Math.abs(sections[0].share-1)>1e-8)throw Error('Unbalanced ventilation')
  const scale=deadSpace/capacity
  for(const s of sections){
    if(!(s.share>0))throw Error('Unventilated segment')
    s.start=s.previous?.end??0
    s.end=s.start+s.ml*scale/s.share
  }
  const paths=new Map<Terminal,ReturnType<typeof trail>>()
  function choose(n:number){
    const fraction=seed(n+169)
    let i=0,j=terminals.length-1
    while(i<j){
      const k=(i+j)>>1
      if(terminals[k].until<fraction)i=k+1
      else j=k
    }
    const end=terminals[i]
    if(!paths.has(end))paths.set(end,trail(end))
    return paths.get(end)!
  }
  const tip=new Vector3()
  function point(id:number,volume:number,p:Vector3,spread:boolean){
    const path=choose(id)
    const u=fraction(seed(id*107+13)+volume/path.capacity)
    const ml=u*path.capacity
    const span=path.section(ml)
    if(spread){
      const angle=seed(id*23)*Math.PI*2
      const z=2*seed(id*71+11)-1,r=Math.sqrt(1-z*z)
      tip.set(r*Math.cos(angle),z,r*Math.sin(angle))
      tip.multiplyScalar(Math.sqrt(seed(id*13+83)))
    }
    const radius=along(span,ml,p,spread?tip:undefined)
    return {u,radius,zone:span.zone,side:path.terminal.root.side}
  }
  return {point,choose,trail,ducts:ducts.map(compile=>compile()),sections,terminals,capacity,scale,neck:neck!,fork,outlets}
}
