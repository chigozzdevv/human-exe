import type { Experience } from '#events'
import type { Player,Tracking } from '#player'
import { guide,stops } from '../player/replay.ts'
import { requestedPlace } from '../simulation/activity.ts'
import { currentSubject } from './location.ts'
import { normalize } from './normalize.ts'

interface Request {
  action:'describe'|'next'|'follow'
  destination?:string
  origin?:string
  tracking?:Tracking
  rate?:number
  restart?:boolean
}

function subject(event:Experience,item:string) {
  const name=item.replace(/^(?:the |my )/,'')
  return /^(?:response|process|event|journey|route|this run|what happens)$/.test(name)||currentSubject(event,name)
}

export function followRequest(event:Experience,raw:string):Request|undefined{
  const text=normalize(raw.replace(/0\.5[×x]/gi,'half speed')).replace(/^(?:please )?(?:(?:can|could|would) you (?:please )?)?/,'')
  if(/\b\d+ *(?:s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?)\b|\b(?:slow down|focus on|zoom in on)\b/.test(text))return
  const speed=text.match(/ (?:at )?(half|normal|double) speed$/)
  const command=speed?text.slice(0,speed.index):text
  const rate=speed?speed[1]==='half'?.5:speed[1]==='double'?2:1:undefined
  const question=command.match(/^(show(?: me)? )?(?:what happens next|what's next|where (?:does )?(.+?) (?:go|goes|move|travel) next)$/)
  if(question&&(!question[2]||subject(event,question[2])))return {action:question[1]?'next':'describe',rate}
  const match=command.match(/^(?:keep following|continue following|follow|track|trace) (.+)$/)
  if(!match)return
  const restart=/ from (?:the )?(?:start|beginning)(?: to (?:the )?(?:finish|end))?$/.test(match[1])
  const phrase=match[1].replace(/ from (?:here|now|(?:the )?(?:start|beginning)(?: to (?:the )?(?:finish|end))?)$/,'')
    .replace(/ (?:all the way )?(?:through (?:the |my )?(?:whole |human )?body|to (?:the )?end|from here on)$/,'')
  if(subject(event,phrase))return {action:'follow',rate,restart}
  const path=phrase.match(/^(.+?) (?:from (?:the |my )?(.+?) )?(to|into|through|until it reaches|throughout) (?:the |my )?(.+)$/)
  if(!path||!subject(event,path[1]))return
  const [,,from,mode,destination]=path
  const origin=from&&!['here','now','start','beginning'].includes(from)?from:undefined
  return {action:'follow',rate,restart:from==='start'||from==='beginning',origin,destination,
    tracking:mode.startsWith('through')?'through':'to'}
}

export function follow(player:Player,request:Request,now:number,directed?:(name:string)=>string|undefined){
  const {event,cut,clock}=player
  const body=player.current().body
  const route=stops(event,cut,body)
  const {action,rate,restart,tracking,origin,destination}=request
  const place=(name:string)=>directed?.(name)??requestedPlace(guide(event,body),name)??
    route.find(stop=>normalize(stop.label)===name||normalize(stop.id)===name)?.id
  const from=origin&&place(origin)
  if(origin&&!from)return 'That starting point is outside this run.'
  let chapter:string|undefined
  if(action!=='follow'){
    const next=route.find(stop=>stop.start>clock.film+1e-6)
    if(action==='describe')return next?'The next view is '+next.label+'.':
      clock.film>=cut.seconds?'This run has ended.':'This is the last part of the run.'
    chapter=next?.id
  }else if(destination){
    chapter=place(destination)
    if(!chapter)return 'That destination is outside this run.'
  }
  const result=player.follow(now,{chapter,from,rate,restart,tracking:action==='next'?'to':tracking})
  if(result==='missing')return from?'This run does not show those views in that order.':'That destination is outside this run.'
  if(result==='past')return clock.film>=cut.seconds?'This run has ended. Ask to replay it.':
    'That point has passed. Ask to replay that part.'
  return 'Following '+event.name+' at '+clock.rate+'×.'
}
