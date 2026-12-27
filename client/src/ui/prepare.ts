import Solver from '../simulation/worker.ts?worker&inline'
import { workloads } from '#events'
import { cached, remember, type SolverInput } from '../simulation/kinetics.ts'

export function warmModels() {
  const queue=[...new Map(workloads.map(item=>[item.join(),item])).values()].filter(input=>!cached(input))
  if (!queue.length || typeof Worker==='undefined') return
  let worker:Worker
  try { worker=new Solver() } catch { return }
  function next() {
    const item=queue.shift()
    if(item) worker.postMessage(item)
    else worker.terminate()
  }
  worker.onmessage=({data:{input,data}}:MessageEvent<{input:SolverInput,data:Float64Array}>)=>{
    try { remember(input,data) } finally {next()}
  }
  worker.onerror=()=>worker.terminate()
  next()
  return ()=>worker.terminate()
}
