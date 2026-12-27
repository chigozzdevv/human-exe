import { engine } from './engine.ts'
import { circuit,models } from './circulation.ts'
import { revision } from './revision.ts'
import distribution from '../../../data/parameters/distribution.json' with {type:'json'}
export const tissues=distribution.tissues
export const networkRevision=revision([tissues,circuit.map(({from,to,pool,flow,ml},i)=>
  [from,to,pool,flow,ml,models.male[i].ml])])

export function previousNetwork(){
  return revision([tissues,circuit.map(({from,to,pool,flow},i)=>[from,to,pool,flow,engine.archived_volume(i,3)])])
}

export type SolverInput = readonly number[]
export const summary=58+3*tissues.length
export const stride=summary+circuit.length*3
const cache=new Map<string,Float64Array>()

export function solve(input:SolverInput) {
  const pointer=engine.oral(...input)
  if(!pointer) throw RangeError('Invalid intake settings')
  const size=engine.oral_length()
  return new Float64Array(engine.memory.buffer,pointer,size).slice()
}

export function remember(input:SolverInput, data:Float64Array) {
  if(!data.length || data.length%stride!==0 || data[0]!==0 || data[data.length-stride]!==86400)
    throw Error('Incomplete transport solution')
  const key=input.join('/')
  if(!cache.has(key)) {
    if(cache.size>=4) cache.delete(cache.keys().next().value!)
    cache.set(key,data)
  }
  return cache.get(key)!
}

export function cached(input:SolverInput) {
  return cache.get(input.join('/'))
}

export function checkpoints(input:SolverInput) {
  const data=cached(input)??remember(input,solve(input))
  let peak=0,brainPeak=0
  for(let i=stride;i<data.length;i+=stride){
    if(data[i+15]>data[peak+15])peak=i
    if(data[i+7]>data[brainPeak+7])brainPeak=i
  }
  function at(seconds:number) {
    if(!(seconds>=0 && seconds<=86400)) throw RangeError('Outside intake interval')
    let lo=0,hi=data.length/stride-1
    while (lo+1<hi) {
      const mid=(lo+hi)>>1
      if(data[mid*stride]<=seconds) lo=mid
      else hi=mid
    }
    const a=lo*stride,b=hi*stride
    const t=(seconds-data[a])/(data[b]-data[a])
    const read=(i:number)=>data[a+i]+t*(data[b+i]-data[a+i])
    function levels(pool:0|1|2=0) {
      const start=summary+pool*circuit.length
      return Float32Array.from(circuit,e=>read(start+e.index))
    }
    return {read,levels}
  }
  return {at,peak:data[peak]/60,brainPeak:data[brainPeak]/60}
}
