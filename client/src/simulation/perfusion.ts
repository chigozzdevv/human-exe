import { circulation, models } from './circulation.ts'
import { circulationAt, restingOutput, type Vitals } from './vitals.ts'
import type { Body } from '#player'

type Edge = typeof models.female[number]
const initial=circulationAt(0).volume

const supply=circulation.female.filter(path=>path.edges.some(e=>e.from==='lFoot'||e.from==='rFoot'))
const restingWork=supply.reduce((sum,p)=>sum+p.flow,0)
const rest=circulation.female.reduce((sum,p)=>sum+p.flow,0)-restingWork
const ratios=models.female.map(e=>{
  const toMuscle=supply.filter(p=>p.edges.includes(e)).reduce((sum,p)=>sum+p.flow,0)
  return {muscle:toMuscle/restingWork,other:(e.flow-toMuscle)/rest}
})

export function regionalFlow(edge:Edge,state:Vitals) {
  const w=state.work
  if(!w) return edge.flow/60*(state.heart.rate*state.heart.stroke/60/restingOutput)
  const {muscle,other}=ratios[edge.index]
  return w.output*(w.share*muscle+(1-w.share)*other)
}

export function passed(edge:Edge,state:Vitals) {
  const w=state.work
  if(!w) return edge.flow*state.seconds/60
  const {muscle,other}=ratios[edge.index]
  return w.muscleMl*muscle+w.otherMl*other
}

const total=(edges:Edge[],predicate:(e:Edge)=>boolean)=>edges.reduce((s,e)=>s+(predicate(e)?e.ml:0),0)

function allocate(body:Body) {
  const edges=models[body]
  const artery=total(edges,e=>e.pool==='artery')
  const vein=total(edges,e=>e.pool==='vein')
  const supply=total(edges,e=>e.pool==='pulmonary' && e.to!=='la')
  const drain=total(edges,e=>e.to==='la')
  return edges.map(e=>{
    const {pool,from,to}=e
    let input=6,output=6,ml=e.ml,gate=-1
    if (pool==='heart') {
      gate=from==='ra' ? 0 : 4
      input=(gate+7)%8
      output=gate+1
      ml=initial[gate]+initial[gate+1]
    } else if (pool==='pulmonary') {
      input=from==='rv' ? 1 : 2
      output=to==='la' ? 3 : 2
      ml*=to==='la' ? initial[3]/drain : initial[2]/supply
    } else if (pool==='artery') {
      if (from==='lv') input=5
      ml*=initial[6]/artery
    } else if (pool==='vein') {
      if (to==='ra') output=7
      ml*=initial[7]/vein
    }
    return {index:e.index,ml,input,output,gate,transit:60*ml/e.flow,flow:e.flow}
  })
}

export const allocation = { female:allocate('female'), male:allocate('male') }

function paths(body:Body) {
  return circulation[body].map(loop=>{
    const edges=loop.edges.map(e=>allocation[body][e.index])
    const seconds=edges.reduce((s,e)=>s+e.transit,0)
    return {edges,seconds,flow:loop.flow}
  })
}
export const pathsByBody={female:paths('female'),male:paths('male')}
type Path=typeof pathsByBody.female[number]

export function volumes(body:Body,{heart}:Vitals) {
  return allocation[body].map(e=>e.ml+(heart.offset[e.input]-heart.offset[e.output])*e.flow/60)
}

// Cumulative valve throughput moves the segment boundaries, so a closed valve cannot pass a parcel.
export function parcel(loop:Path,time:number,{heart}:Vitals) {
  const dt=heart.offset
  const start=dt[loop.edges[0].input]
  let t=((time+start)%loop.seconds+loop.seconds)%loop.seconds-start
  for (const e of loop.edges) {
    const elapsed=t+dt[e.input]
    if (t+dt[e.output]<e.transit) {
      let fraction=elapsed/(e.transit+dt[e.input]-dt[e.output])
      if (e.gate>=0) {
        const atrial=initial[e.gate]*60/e.flow+dt[e.input]-dt[e.gate]
        const ventricular=initial[e.gate+1]*60/e.flow+dt[e.gate]-dt[e.output]
        fraction=elapsed<atrial ? .5*elapsed/atrial : .5+.5*(elapsed-atrial)/ventricular
      }
      return {index:e.index,fraction:Math.min(1,Math.max(0,fraction))}
    }
    t-=e.transit
  }
  return {index:loop.edges[0].index,fraction:0}
}

export function oxygenation(edge:Edge, fraction:number, state:Vitals) {
  const {pool,from,to}=edge
  const {oxygen}=state.lung
  const saturation=(content:number)=>Math.max(0,Math.min(1,(content-.148)/.05))
  const arterial=state.measured?Math.max(0,Math.min(1,(state.measured.saturation-.74)/.24)):saturation(oxygen.arterial)
  const venous=Math.min(arterial,saturation(oxygen.venous))
  if (pool==='pulmonary') {
    if (to==='la') return arterial
    return from.endsWith('Lung') ? venous+(arterial-venous)*fraction : venous
  }
  if (pool==='heart') return from==='la'?arterial:venous
  let used=venous
  if(state.work&&(pool==='bed'||pool==='vein')){
    const {muscle}=ratios[edge.index]
    const supply=regionalFlow(edge,state)
    const active=supply>0?state.work.output*state.work.share*muscle/supply:0
    used+=(saturation(state.work.oxygen)-venous)*active
  }
  if (pool==='vein') return used
  if (pool==='bed') return arterial+(used-arterial)*fraction
  return arterial
}
