import type { Frame,Pose } from '#player'
import { inspection,type Snapshot } from '../molecular/inspection.ts'
import { orbitBetween } from '../molecular/scale.ts'
import { ease } from './journey.ts'

export function transitions(){
  const travel=inspection()
  let manual:{pose:Pose,elapsed:number,at?:number,duration:number}|undefined
  let returning=false
  function cancel(){
    manual=undefined
    returning=false
    travel.cancel()
  }
  function select(from?:Snapshot,to?:Snapshot){
    const a=from?.frame,b=to?.frame
    if(!a||!b||!b.rejoin||a.run!==b.run||a.body!==b.body||a.film!==b.film||a.signal!==b.signal||a.chart){
      manual=undefined
      returning=false
      return travel.select(from,to)
    }
    if(a.rejoin){
      if(a.pose!==b.pose)cancel()
      return
    }
    if(a.inspecting||a.solute||a.volume){
      travel.select(from,{...to,frame:{...b,playing:false}})
      returning=true
      return
    }
    cancel()
    const {yaw,pitch,zoom,panX=0,panY=0}=a.pose
    const angle=Math.atan2(Math.sin(yaw),Math.cos(yaw))
    const distance=Math.hypot(angle,pitch,Math.log(zoom),panX,panY)
    if(distance>.0001)manual={pose:a.pose,elapsed:0,duration:350+190*Math.min(3,distance)}
  }
  function sample(now:number,reduced:boolean){
    const path=travel.sample(now,reduced)
    if(!path)returning=false
    if(reduced)manual=undefined
    return path
  }
  function recenter(frame:Frame,now:number){
    if(!manual)return frame
    const s=manual
    s.elapsed+=Math.min(68,Math.max(0,now-(s.at??now)))
    s.at=now
    if(s.elapsed>=s.duration){
      manual=undefined
      return frame
    }
    return {...frame,pose:orbitBetween(s.pose,frame.pose,ease(s.elapsed/s.duration))}
  }
  return {select,sample,recenter,cancel,get holding(){return returning||!!manual}}
}
