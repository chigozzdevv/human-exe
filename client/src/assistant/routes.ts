import type { Player } from '#player'
import { replayRange } from '../player/replay.ts'
import { explainPassage } from '../simulation/exposure/detail.ts'
import { currentSubject } from './location.ts'

function recorded(clips:Record<string,unknown>,phrase:string,from?:string,to?:string){
  const key=phrase.replaceAll(' ','-')
  if(Object.hasOwn(clips,key)&&explainPassage(key))return key
  if(/^(?:arm (?:supply|circulation)|blood sample|blood cells|blood in (?:arm|vein)|plasma sample)$/.test(phrase))return 'blood-sample'
  if(/^(?:venous return|arm to heart|blood returning to heart|return to heart)$/.test(phrase))return 'venous-return'
  if(!to)return
  const source=from==='plasma'?'arm':from
  return Object.keys(clips).find(id=>id.endsWith('-to-'+to)&&(!source||source==='blood'||id.startsWith(source+'-')))
}

export function passage(player:Player,text:string,now:number,exact=false){
  const {event}=player
  const clips=event.depiction?.clips
  const route=event.journey?.route
  if(!clips&&!route)return
  const request=text.match(/^(?:replay|show(?: me)?|follow) (.+?)(?: (?:at )?(half speed))?$/)
  if(!request&&!/^how (?:does|did) /.test(text))return
  let raw=(request?.[1]??text).replace(/\b(?:the|my) /g,'').replace(/ (?:section|part)$/,'')
  const subject=raw.match(/^how (?:(?:did|does) )?(.+?) (reach(?:es)?|gets?|travels?|go(?:es)?|moves?|enter(?:s)?|cross(?:es)?) (.+)$/)
  const named=raw.match(/^(.+?) (from .+? to .+)$/)
  const item=subject?.[1]??named?.[1]
  if(item&&item!=='blood'&&!currentSubject(event,item))return 'That request does not match the current event.'
  if(subject)raw=/^(?:get|travel|go|move)/.test(subject[2])?subject[3]:'to '+subject[3]
  else if(named)raw=named[2]
  const phrase=raw.replace(/\bkidneys\b/,'kidney').replace(/\bmuscles\b/,'muscle')
    .replace(/\baorta\b/,'artery').replace(/\b(?:arm vein|left arm)\b/,'arm')
    .replace(/\b(?:small )?intestine\b/,'gut').replace(/\bblood brain barrier\b/,'barrier')
    .replace(/\bbloodstream\b/,'blood').replace(/^route to |^blood supply to |^into /,'to ')
  const trip=phrase.match(/^(?:(?:from )?(arm|artery|heart|plasma|blood|gut|liver) )?to (\w+)$/)
  const from=trip?.[1],to=trip?.[2]
  let chapter:string|undefined,description:string|undefined
  if(route){
    if(!to)return
    const path=route(from,to,item==='blood')
    if(!path||!replayRange(event,player.cut,path[0]))return exact?undefined:'That route is outside this edit.'
    chapter=path[0]
    description=path[1]
  }else if(clips){
    chapter=recorded(clips,phrase,from,to)
    if(!chapter&&!trip)return
    if(!chapter||!Object.hasOwn(clips,chapter))return exact?undefined:'That route is outside this recording.'
    description=explainPassage(chapter)
  }
  if(!chapter||!request)return description
  const rate=request[2]?.5:1
  player.replay(chapter,rate,now)
  return 'Replaying '+chapter.replaceAll('-',' ')+' at '+rate+'×.'
}
