import { Vector3 } from 'three'
import { edgeIndex, type Transport } from '../../simulation/transport.ts'
import { capillary } from './cortex.ts'
import type { Sample } from './plexus.ts'
import { particles, seed, fraction,scatter } from './particles.ts'

const bed=edgeIndex('lBrain','lDrain')
export type CorticalSignal={strength:number,product:number,tissue:number,net:number|null}
export function signals(s:Transport):CorticalSignal {
  const strength=1-Math.exp(-14*s.levels[bed])
  const product=s.field?1-Math.exp(-14*s.field.products[bed]):0
  const tissue=s.balance?1-Math.exp(-s.balance.brain):strength
  const flow=s.balance?1-Math.exp(-Math.abs(s.balance.exchange)*480):strength
  const net=s.balance&&s.balance.exchange<0?-flow:flow
  return {strength,product,tissue,net}
}

export function corticalFlow(sample:Sample,clock:number,signal:CorticalSignal,add:ReturnType<typeof particles>['add']) {
  const {site,stations,x,y,routes}=sample
  const {strength,product,tissue,net}=signal
  const p=new Vector3()
  const flow=net===null?0:Math.abs(net)
  for(let i=0;i<49;i++) {
    const t=fraction(scatter(i+45)+clock*.281)
    const h=t*(stations.length-1),k=Math.floor(h)
    const a=stations[k],b=stations[k+1]
    const r=(a.radius+(b.radius-a.radius)*(h-k))*(.959+.018*scatter(i+14))
    const angle=2.41*i+clock*.33
    p.lerpVectors(a.center,b.center,h-k).addScaledVector(x,r*Math.cos(angle)).addScaledVector(y,r*Math.sin(angle))
    const fade=Math.sin(Math.PI*t)**.5
    add(p,.784,fade*(i%3?strength:product),Number(i%3===0))
  }
  if(!routes.length)return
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
