import Solver from '../simulation/worker.ts?worker'
import { kernel } from '../simulation/engine.ts'
import { resolve,workloads } from '#events'
import { session,type Plan,type Player,type Snapshot } from '#player'
import { cached, remember, type SolverInput } from '../simulation/kinetics.ts'

let preview:{key:string,player:Player}|undefined

export function prepareRun(plan?:Plan) {
  if(!plan){preview=undefined;return}
  const key=JSON.stringify(plan)
  if(preview?.key!==key)preview={key,player:session(resolve(plan.event,plan.selection),plan)}
  const {player}=preview
  const frame=player.current()
  return {player,frame,tracer:player.event.journey?.sample(frame),observation:player.event.depiction?.sample(frame)}
}

export function openRun(plan:Plan,saved?:Snapshot){
  const prepared=preview
  preview=undefined
  if(!saved&&prepared?.key===JSON.stringify(plan))return prepared.player
  return session(resolve(plan.event,plan.selection),plan,saved)
}

export function warmModels() {
  const queue=[...new Map(workloads.map(item=>[item.join(),item])).values()].filter(input=>!cached(input))
  if (!queue.length || typeof Worker==='undefined') return
  let worker:Worker
  try { worker=new Solver() } catch { return }
  function next() {
    const item=queue.shift()
    if (!item) return worker.terminate()
    try { worker.postMessage({ input: item, kernel }) } catch { worker.terminate() }
  }
  worker.onmessage=({data:{input,data}}:MessageEvent<{input:SolverInput,data:Float64Array}>)=>{
    try { remember(input,data) } finally {next()}
  }
  worker.onerror=()=>worker.terminate()
  next()
  return ()=>worker.terminate()
}
