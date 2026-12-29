import type { Frame } from '#player'
import type { Observation } from '../../simulation/activity.ts'
import type { Transport } from '../../simulation/transport.ts'
import { directedSites } from '../../simulation/sites.ts'
import { crossingFrame,relocate,type Crossing } from '../atlas/relocate.ts'
import { ease } from '../atlas/journey.ts'
import { onAtlas,sampleSite,type SampleSite } from './sampling.ts'

export type Snapshot={frame:Frame,place?:string,tracer?:Transport,observation?:Observation}

function focus(shot:Snapshot){
  const {frame,observation}=shot
  const sample=frame.solute??frame.volume
  if(sample)return {key:frame.clip!.chapter,name:sample.name,shot,sample}
  if(!frame.inspecting)return
  const key=frame.view+'-'+Number(frame.pose.atomic??false)
  const stage=observation?.molecular
  if(stage?.locked)return {key,name:stage.id,shot,stage}
  const site=frame.view==='binding'?observation?.medicine?.binding??observation?.binding:undefined
  const directed=!observation&&Object.hasOwn(directedSites,frame.view)?directedSites[frame.view as keyof typeof directedSites]:undefined
  return {key,name:site?.id??directed??'',shot,site}
}

type Target=NonNullable<ReturnType<typeof focus>>
type Travel={base:Snapshot,target:Target,pair?:'isolate'|'extract'|'compare',host?:Snapshot,route?:Crossing,progress:number,entering:boolean,elapsed?:number,continuation?:Travel}

function environment(base:Snapshot,target:Target):Snapshot|undefined {
  const {frame,observation,tracer}=target.shot
  if(frame.pose.atomic&&target.key.startsWith(base.frame.view+'-'))return
  const host=target.stage?.host
  const current=base.observation
  const site=current?.medicine?.site??current?.visit?.site??current?.inspection
  const pose={pitch:0,yaw:0,zoom:1}
  const active=current?.molecular
  if(host&&observation&&site!==host&&!(active&&active.weight>.5&&active.host===host)){
    return {frame:{...frame,view:host,pose},observation:{...observation,molecular:undefined,cortical:undefined,inspection:host},tracer}
  }
  if(tracer&&!target.sample){
    const subject=frame.view
    const neural=subject==='receptor'||subject==='adenosine'
    const view=neural?'surface':subject==='cyp'?'hepatocyte':undefined
    const local=neural?['surface','receptor','adenosine']:['cyp','hepatocyte']
    if(view&&!local.includes(base.frame.view))return {frame:{...frame,view,pose},tracer}
  }
}

function zoom(shot:Snapshot,factor:number){
  const {frame}=shot
  return {...shot,frame:{...frame,pose:{...frame.pose,zoom:Math.min(35,frame.pose.zoom*factor)}}}
}

function journey(base:Snapshot,target:Target,entering:boolean):Travel{
  if(base.frame.volume&&target.shot.frame.volume&&sampleSite(base)===sampleSite(target.shot)){
    return {base,target,entering,progress:entering?0:1,pair:'compare'}
  }
  return {base,target,host:environment(base,target),route:relocate(base,target.shot),progress:entering?0:1,entering}
}

function linkedSample(shot:Snapshot){
  const {frame}=shot
  const volume=frame.via
  if(!volume?.count||volume.model!==frame.solute?.model||!frame.clip)return
  const clip={chapter:'sample-'+volume.key,end:frame.clip.end}
  const origin={...shot,frame:{...frame,clip,volume,via:undefined,solute:undefined,pose:{yaw:0,pitch:0,zoom:1}}}
  if(sampleSite(origin))return {origin,pair:'isolate' as const}
}

function fieldPhase(site:SampleSite,t:number){
  const position=Math.max(0,(t-.435)/.565)
  const immersion=ease(t,onAtlas(site)?0:.196,.77)
  return {site,position,immersion,arrived:ease(t,.032,.24),weight:ease(position,.088,.552)}
}

export function inspection(){
  let travel:Travel|undefined
  let link:{origin:Snapshot,pair:'isolate'|'extract'}|undefined
  function cancel(){
    travel=undefined
    link=undefined
  }
  function select(from?:Snapshot,to?:Snapshot){
    if(!from||!to||to.frame.playing||to.frame.run!==from.frame.run||to.frame.body!==from.frame.body||
      Math.abs(to.frame.film-from.frame.film)>1e-6||to.frame.chart)return cancel()
    const previous=focus(from),next=focus(to)
    if(previous?.key===next?.key){
      if(from.frame.signal!==to.frame.signal)return cancel()
      if(from.frame.pose!==to.frame.pose)travel=undefined
      return
    }
    const returnPath=link??linkedSample(from)
    link=undefined
    if(travel?.continuation?.pair==='isolate'&&travel.continuation.target.key===previous?.key&&!next){
      travel.continuation=undefined
      travel.entering=false
      travel.base=to
      return
    }
    if(returnPath&&previous&&from.frame.solute&&(!next||!next.shot.frame.solute&&
      (!to.frame.volume||returnPath.origin.frame.volume?.key!==to.frame.volume.key))){
      const {origin,pair}=returnPath
      const reverse=travel?.pair===pair&&travel.target.key===previous.key?travel:undefined
      const through=focus(origin)
      travel={base:origin,target:previous,pair,entering:false,progress:reverse?.progress??1,elapsed:reverse?.elapsed,
        continuation:next?journey(origin,next,true):through&&journey(to,through,false)}
      return
    }
    const source=!previous?.sample&&next?linkedSample(to):undefined
    if(next&&source){
      link=source
      travel=journey(from,focus(source.origin)!,true)
      travel.continuation={base:source.origin,target:next,pair:'isolate',entering:true,progress:0}
      return
    }
    if(!previous?.sample&&next&&to.frame.solute?.model.deposit){
      link={origin:from,pair:'extract'}
      travel={base:from,target:next,pair:'extract',entering:true,progress:0}
      return
    }
    if(previous?.sample&&next?.sample&&(!from.frame.volume||!to.frame.volume)){
      const entering=!from.frame.solute||!to.frame.volume
      const [base,target]=entering?[from,next]:[to,previous]
      const field=base.frame.volume
      const pair=field?.count&&field.model===target.shot.frame.solute?.model?'isolate':'compare'
      if(pair==='isolate'&&entering)link={origin:from,pair}
      if(travel?.pair===pair&&travel.target.key===target.key&&travel.base.frame.clip?.chapter===base.frame.clip?.chapter){
        travel.entering=entering
        travel.continuation=undefined
        travel.base=base
        travel.target=target
      }else travel={base,target,entering,pair,progress:entering?0:1}
      return
    }
    const target=next??previous
    if(!target)return cancel()
    const entering=!!next
    if(travel&&!travel.pair&&travel.target.key===target.key&&travel.entering!==entering){
      travel.entering=entering
      travel.target=target
      travel.base=entering?from:to
      travel.host=environment(travel.base,target)
      travel.route=relocate(travel.base,target.shot)
      return
    }
    travel=journey(entering?from:to,target,entering)
  }
  function sample(now:number,reduced:boolean){
    if(reduced)return cancel()
    while(travel){
      const step=advance(travel,now)
      if(step)return step
      travel=travel.continuation
    }
  }
  function advance(travel:Travel,now:number){
    const {target,base,host,route,entering,pair}=travel
    const active=base.observation?.molecular
    const contact=active&&target.stage&&active.id===target.stage.id&&active.host===target.stage.host&&
      active.weight===1&&!active.overlap&&!base.frame.solute&&!base.frame.volume?active:undefined
    const elapsed=travel.elapsed==null?0:Math.min(86,Math.max(0,now-travel.elapsed))
    travel.elapsed=now
    const flight=route?.duration??0
    const sampled=route?.destination
    const descent=contact?620:pair==='isolate'?835:pair==='extract'?1050:pair?385:sampled?1550:
      (target.sample?590:target.name?920:680)+(host?490:0)
    const outgoing=route?.origin&&base.frame.volume?route.origin:undefined
    const molecule=!pair&&!contact&&!base.frame.volume&&!base.frame.solute&&active?.weight?active:undefined
    const withdrawal=outgoing?1370:molecule?816:0
    const duration=withdrawal+flight+descent
    const p=travel.progress+=(entering?1:-1)*elapsed/duration
    if(entering?p>=1:p<=0)return
    const ms=duration*p-withdrawal
    const depart=molecule?Math.max(0,-ms/withdrawal):undefined
    const leaving=outgoing&&ms<0?fieldPhase(outgoing,-ms/withdrawal):undefined
    const near=Math.max(0,(ms-flight)/descent)
    const destination=sampled&&fieldPhase(sampled,near)
    const position=destination?.position??(host?Math.max(0,(near-.34)/.66):near)
    const weight=contact?ease(position,.24,.74):pair==='isolate'?ease(position,.49,.88):
      pair==='extract'?ease(position,.037,.344):pair?ease(position):destination?.weight??ease(position,.088,.552)
    const arrived=destination?.arrived??(host?ease(near,.036,.331):0)
    const immersion=destination?.immersion
    const approach=1+1.32*ease(position,0,.58)
    const crossing=route&&crossingFrame(route,Math.max(0,ms),leaving?.immersion??immersion)
    if(crossing&&outgoing)crossing.weight=1
    const origin=pair||contact||outgoing||route?.local?base:zoom(base,crossing?1-.48*crossing.weight:host?1+.48*arrived:approach)
    const entry=route&&route.end>1?.97:.56
    const via=host&&zoom(host,(entry+(1-entry)*ease(near,.04,.38))*approach)
    return {target,base:origin,host:via,crossing,depart,leaving,pair,contact,weight,arrived,immersion,progress:p,position,entering}
  }
  return {select,sample,cancel}
}
