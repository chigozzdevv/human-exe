import { Vector3 } from 'three'
import type { Exposure } from '../../simulation/exposure/index.ts'
import { edgeIndex, type Transport } from '../../simulation/transport.ts'
import { corticalSolutes,soluteDepth,soluteRing,soluteFade } from './transit.ts'
import { capillary } from './cortex.ts'
import type { Sample } from './plexus.ts'
import { particles, seed, fraction,scatter,sampleSolute } from './particles.ts'

const bed=edgeIndex('lBrain','lDrain')
export type CorticalSignal={strength:number,product:number,tissue:number,net:number|null}
export function tissueSignal(d:Exposure,sample?:{parent:number,product:number}):CorticalSignal{
  const brain=d.amounts?.species[0].tissues.find(s=>s.site==='brain')
  const net=brain?Math.sign(brain.change)*Math.sqrt(Math.abs(brain.change)):null
  return {strength:sample?.parent??0,product:sample?.product??0,tissue:brain?.strength??d.strength.brain??0,net}
}

export function signals(s:Transport):CorticalSignal {
  const strength=s.levels[bed]
  const product=s.field?.products[bed]??0
  const tissue=s.balance?1-Math.exp(-s.balance.brain):strength
  const flow=s.balance?1-Math.exp(-Math.abs(s.balance.exchange)*480):strength
  const net=s.balance&&s.balance.exchange<0?-flow:flow
  return {strength,product,tissue,net}
}

export function corticalFlow(sample:Sample,clock:number,signal:CorticalSignal,add:ReturnType<typeof particles>['add']) {
  const {stations,x,y}=sample
  const {strength,product}=signal
  const p=new Vector3()
  for(let i=0;i<corticalSolutes;i++) {
    const t=soluteDepth(i,clock)
    const h=t*(stations.length-1),k=Math.floor(h)
    const a=stations[k],b=stations[k+1]
    const r=(a.radius+(b.radius-a.radius)*(h-k))*soluteRing(i)
    const angle=2.41*i+clock*.33
    p.lerpVectors(a.center,b.center,h-k).addScaledVector(x,r*Math.cos(angle)).addScaledVector(y,r*Math.sin(angle))
    const fade=soluteFade(t)
    const {weight,violet}=sampleSolute(strength,product,i)
    add(p,.784,fade*weight,violet)
  }
  barrierFlow(sample,clock,signal,add)
}

export function barrierFlow(sample:Sample,clock:number,{tissue,net}:CorticalSignal,add:ReturnType<typeof particles>['add']) {
  const {site,routes}=sample
  if(!routes.length)return
  const p=new Vector3()
  const flow=net===null?0:Math.abs(net)
  for(let i=0;i<42;i++) {
    const route=routes[i%routes.length]
    const phase=fraction(scatter(i+11)+clock*8.4/(route.length+3))
    const t=net!==null&&net<0?1-phase:phase
    if(t<.142)p.lerpVectors(site,capillary,t/.142)
    else route.sample((t-.142)/.858,p)
    add(p,1.04,flow*(.62+.36*seed(i*3))*Math.sin(Math.PI*t)**.42)
    if(i<26) {
      route.sample(.24+.685*scatter(i*37)+.044*Math.sin(i+clock*1.41),p)
      add(p,.69,tissue*(.23+.16*Math.sin(i+clock*2)))
    }
  }
}
