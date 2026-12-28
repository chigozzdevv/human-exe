import type { Frame } from '#player'
import type { Observation } from '../../simulation/activity.ts'
import type { Transport } from '../../simulation/transport.ts'
import { ease } from '../atlas/journey.ts'

export type Snapshot={frame:Frame,tracer?:Transport,observation?:Observation}

function focus(shot:Snapshot){
  const {frame,observation}=shot
  const sample=frame.solute??frame.volume
  if(sample)return {key:frame.clip!.chapter,name:sample.name,shot}
  const stage=observation?.molecular
  if(frame.inspecting&&stage?.locked)
    return {key:frame.view+'-'+Number(frame.pose.atomic??false),name:stage.id,shot,stage}
}

type Target=NonNullable<ReturnType<typeof focus>>
type Travel={base:Snapshot,target:Target,progress:number,entering:boolean,elapsed?:number}

export function inspection(){
  let travel:Travel|undefined
  function cancel(){travel=undefined}
  function select(from?:Snapshot,to?:Snapshot){
    if(!from||!to||to.frame.playing||to.frame.run!==from.frame.run||to.frame.body!==from.frame.body||
      Math.abs(to.frame.film-from.frame.film)>1e-6||to.frame.chart)return cancel()
    const previous=focus(from),next=focus(to)
    if(previous?.key===next?.key){
      if(from.frame.pose!==to.frame.pose||from.frame.signal!==to.frame.signal)return cancel()
      return
    }
    const target=next??previous
    if(!target||previous&&next&&!previous.stage&&!next.stage)return cancel()
    const entering=!!next
    if(travel&&travel.target.key===target.key&&travel.entering!==entering){
      travel.entering=entering
      travel.target=target
      travel.base=entering?from:to
      return
    }
    travel={base:entering?from:to,target,progress:entering?0:1,entering}
  }
  function sample(now:number,reduced:boolean){
    if(reduced||!travel)return cancel()
    const {target,base,entering}=travel
    const elapsed=travel.elapsed==null?0:Math.min(86,Math.max(0,now-travel.elapsed))
    travel.elapsed=now
    const duration=target.stage?920:590
    const p=travel.progress+=(entering?1:-1)*elapsed/duration
    if(entering?p>=1:p<=0)return cancel()
    const weight=ease(p,.088,.552)
    const zoom=1+1.32*ease(p,0,.58)
    const pose={...base.frame.pose,zoom:Math.min(35,base.frame.pose.zoom*zoom)}
    return {target,base:{...base,frame:{...base.frame,pose}},weight,progress:p,entering}
  }
  return {select,sample,cancel}
}
