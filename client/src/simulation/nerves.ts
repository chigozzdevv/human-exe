import type { Vitals } from './vitals.ts'
import type { Physiology } from './physiology.ts'

export const nerves={
  phrenic:'Phrenic nerve',vagus:'Vagus nerve',cardiac:'Cardiac branches',pulmonary:'Pulmonary branches',
  gastric:'Gastric branches',brachial:'Brachial plexus',axillary:'Axillary nerve',musculocutaneous:'Musculocutaneous nerve',
  median:'Median nerve',ulnar:'Ulnar nerve',radial:'Radial nerve',femoral:'Femoral nerve',motor:'Quadriceps motor branches',
  saphenous:'Saphenous nerve',sciatic:'Sciatic nerve',tibial:'Tibial nerve',fibular:'Common fibular nerve',
} as const
export type Nerve=keyof typeof nerves
export const kinds=Object.keys(nerves) as Nerve[]
export function nerveKey(key:string|null) {
  const name=key?.startsWith('nerve_')?key.slice(6):''
  if(Object.hasOwn(nerves,name))return name as Nerve
}

export type Cable={kind:Nerve,side:number,from:number,to:number,source:number[],path:number[]}

const clamp=(x:number)=>Math.min(1,Math.max(0,x))
export function excitation(vital:Vitals,recording?:Physiology) {
  const {lung,stride}=vital
  const pressure=recording?.at.musclePressure
  const swing=pressure==null?undefined:clamp(-pressure/Math.max(1,-recording!.minimum.musclePressure))
  const flow=clamp(lung.airflow/720)
  const emg=recording?.at.emg
  const surface=emg==null?undefined:clamp((emg-recording!.minimum.emg)/Math.max(1,recording!.maximum.emg-recording!.minimum.emg))
  const inspiratory=swing==null?flow:clamp(.68*swing+.46*flow)
  const stretch=clamp(lung.breath*.46)
  return {inspiratory,stretch,surface,left:stride?.l.activation??0,right:stride?.r.activation??0}
}

export function conduction(segments:Cable[]) {
  const edges=new Map<number,number[]>()
  const incoming=new Map<number,number>()
  const nodes=new Map<number,number[]>()
  function join(id:number,p:number[]) {
    const previous=nodes.get(id)
    if(previous && previous.some((v,k)=>v!==p[k])) throw Error('Nerve junction mismatch '+id)
    nodes.set(id,p)
  }
  const lengths=segments.map(({path,from,to,side,kind},i)=>{
    if(!nerves[kind]||Math.abs(side)!==1||path.length<8||path.length%4||!path.every(Number.isFinite))
      throw RangeError('Invalid nerve path '+i)
    const ids=edges.get(from)??[]
    ids.push(i)
    edges.set(from,ids)
    incoming.set(to,(incoming.get(to)??0)+1)
    join(from,path.slice(0,3))
    join(to,path.slice(-4,-1))
    const along=[0]
    for(let k=4;k<path.length;k+=4) {
      const d=Math.hypot(path[k]-path[k-4],path[k+1]-path[k-3],path[k+2]-path[k-2])
      if(!(d>0&&path[k-1]>0&&path[k+3]>0))throw RangeError('Empty nerve interval '+i)
      along.push(along.at(-1)!+d)
    }
    return along
  })
  const roots=[...nodes.keys()].filter(id=>!incoming.has(id))
  const order=[...roots]
  const rank=new Map(roots.map(id=>[id,0]))
  for(const key of order) {
    for(const i of edges.get(key)??[]) {
      const {to}=segments[i]
      rank.set(to,Math.max(rank.get(to)??0,rank.get(key)!+lengths[i].at(-1)!))
      const parents=incoming.get(to)!-1
      incoming.set(to,parents)
      if(parents===0)order.push(to)
    }
  }
  if(order.length!==nodes.size)throw Error('Cycle in directed nerve scaffold')
  const fibres=segments.map((s,i)=>{
    const a=rank.get(s.from)!,b=rank.get(s.to)!
    const positions=lengths[i].map(d=>a+(b-a)*d/lengths[i].at(-1)!)
    return {...s,positions}
  })
  return {fibres,roots,nodes,rank,edges}
}
