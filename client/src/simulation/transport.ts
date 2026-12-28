import type { Balance, Field } from './oral.ts'
import { circuit } from './circulation.ts'

export interface Transport {
  place?:string
  reaction?:string
  enzyme?:string
  liquid?:{dark:string,light:string}
  minutes: number
  seconds: number
  motion:number
  levels: Float32Array
  halfLife: number
  dose: number
  gut: number
  systemic: number
  removed: number
  rate: number
  portal: number
  hepatic: number
  cerebral: number
  field?: Field
  balance?: Balance
}

// This sampling clock keeps a representative pulse visible across hours of accelerated playback.
export function cadence(knots:number[][],seconds:number) {
  const end=knots.findIndex(point=>seconds<=point[0])
  if(end<0 || seconds<0) throw RangeError('Outside motion sampling interval')
  if(end===0) return knots[0][1]
  const [a,from]=knots[end-1],[b,to]=knots[end]
  return from+(to-from)*(seconds-a)/(b-a)
}

export function edgeIndex(from:string,to:string) {
  const edge = circuit.find(e => e.from===from && e.to===to)
  if (!edge) throw Error('Missing transport segment '+from+' → '+to)
  return edge.index
}

const left = edgeIndex('lCarotid','lBrain'), right = edgeIndex('rCarotid','rBrain')
const portal = edgeIndex('portal','liver'), hepatic = edgeIndex('liver','hepatic')

export function distribution(levels: Float32Array) {
  return {
    levels, portal:levels[portal], hepatic:levels[hepatic],
    cerebral:(levels[left]+levels[right])/2,
  }
}
