import type { Experience } from '#events'
import type { Player,Tracking } from '#player'
import { guide,stops } from '../player/replay.ts'
import { requestedPlace } from '../simulation/activity.ts'
import { currentSubject } from './location.ts'
import { normalize } from './normalize.ts'

interface Request {
  action:'describe'|'next'|'follow'
  destination?:string
  tracking?:Tracking
  rate?:number
  restart?:boolean
}

function subject(event:Experience,item:string) {
  const name=item.replace(/^(?:the |my )/,'')
  return /^(?:response|process|event|journey|route|this run|what happens)$/.test(name)||currentSubject(event,name)
}

export function followRequest(event:Experience,raw:string):Request|undefined{
  const text=normalize(raw.replace(/0\.5[×x]/gi,'half speed')).replace(/^please /,'')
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
  const path=phrase.match(/^(.+?) (?:from here )?(to|into|through|until it reaches|throughout) (?:the |my )?(.+)$/)
  if(!subject(event,path?.[1]??phrase))return
  return {action:'follow',rate,restart,destination:path?.[3],tracking:path?.[2]?.startsWith('through')?'through':'to'}
}

export function follow(player:Player,request:Request,now:number,directed?:string){
  const {event,cut,clock}=player
  const body=player.current().body
  const route=stops(event,cut,body)
  const {action,rate,restart,tracking,destination}=request
  let chapter:string|undefined
  if(action!=='follow'){
    const next=route.find(stop=>stop.start>clock.film+1e-6)
    if(action==='describe')return next?'The next view is '+next.label+'.':
      clock.film>=cut.seconds?'This run has ended.':'This is the last part of the run.'
    chapter=next?.id
  }else if(destination){
    chapter=directed??requestedPlace(guide(event,body),destination)??
      route.find(stop=>normalize(stop.label)===destination||normalize(stop.id)===destination)?.id
    if(!chapter)return 'That destination is outside this run.'
  }
  const result=player.follow(now,{chapter,rate,restart,tracking:action==='next'?'to':tracking})
  if(result==='missing')return 'That destination is outside this run.'
  if(result==='past')return clock.film>=cut.seconds?'This run has ended. Ask to replay it.':
    'That point has passed. Ask to replay that part.'
  return 'Following '+event.name+' at '+clock.rate+'×.'
}
