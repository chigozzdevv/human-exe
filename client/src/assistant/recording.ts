import { normalize } from './normalize.ts'
import { currentSubject,location } from './location.ts'
import { explainPassage } from '../simulation/exposure/detail.ts'
import { requestedPlace } from '../simulation/activity.ts'
import type { Player } from '#player'
import type { Field, ClockUnit } from '#simulation'
export const recordingHelp='Ask for the current value, a named signal, a comparison, a source time or the source.'
const factors = { seconds: 1, minutes: 60, hours: 3600, days: 86400, percent: 1 }
const action = /^(go to|jump to|seek to|what changed (?:in|over) the last) (\d+(?:\.\d+)?) *(d|days?|h|hours?|m|min|minutes?|s|seconds?|%|percent)$/

function passage(player:Player,text:string,now:number){
  const clips=player.event.depiction?.clips
  if(!clips||!player.event.track)return
  const request=text.match(/^(?:replay|show(?: me)?|follow) (.+?)(?: (?:at )?(half speed))?$/)
  if(!request&&!/^how (?:does|did) /.test(text))return
  let raw=(request?.[1]??text).replace(/\b(?:the|my) /g,'').replace(/ (?:section|part)$/,'')
  const subject=raw.match(/^how (?:(?:did|does) )?(.+?) (reach(?:es)?|gets?|travels?|go(?:es)?|moves?) (.+)$/)
  if(subject){
    if(subject[1]!=='blood'&&!currentSubject(player.event,subject[1]))return 'That request does not match the current event.'
    raw='how it '+(subject[2].startsWith('reach')?'reaches ':'gets ')+subject[3]
  }
  const phrase=raw.replace(/^blood from /,'from ').replace(/\bkidneys\b/,'kidney').replace(/\bmuscles\b/,'muscle')
    .replace(/\baorta\b/,'artery').replace(/\b(?:arm vein|left arm)\b/,'arm')
  const key=phrase.replaceAll(' ','-')
  let chapter=Object.hasOwn(clips,key)?key:undefined
  if(!chapter){
    if(/^(?:arm (?:supply|circulation)|blood sample|blood cells|blood in (?:arm|vein)|plasma sample)$/.test(phrase))chapter='blood-sample'
    else if(/^(?:venous return|arm to heart|blood returning to heart|return to heart)$/.test(phrase))chapter='venous-return'
    else{
      const trip=phrase.match(/^(?:how (?:it|blood) (?:travels |goes |gets |reaches )?)?(?:from )?(arm|artery|heart|plasma|blood) to (\w+)$/)
      const reach=phrase.match(/^(?:how (?:it|blood) (?:reaches|gets to|travels to)|route to|blood supply to) (\w+)$/)
      if(!trip&&!reach)return
      const source=trip?.[1]==='plasma'?'arm':trip?.[1]
      const end=trip?.[2]??reach![1]
      chapter=Object.keys(clips).find(id=>id.endsWith('-to-'+end)&&(!source||source==='blood'||id.startsWith(source+'-')))
    }
  }
  if(!chapter||!Object.hasOwn(clips,chapter))return 'That route is outside this recording.'
  if(!request)return explainPassage(chapter)
  const rate=request[2]?.5:1
  player.replay(chapter,rate,now)
  return 'Replaying '+chapter.replaceAll('-',' ')+' at '+rate+'×.'
}

export function answerRecording(player: Player, text: string, now: number) {
  const frame=player.current()
  const { run, source, values, sampled, signal, row } = frame
  if (!run.track || !player.event.track) throw TypeError('Expected a recording')
  const experience=player.event.depiction
  if(experience) {
    const route=passage(player,text,now)
    if(route)return route
    const state=experience.sample(frame)
    const place=location(player.event,text,frame,state)
    if(place)return place
    if(state.axis){
      if(state.axis.kind==='daytime'){
        const hour=text.match(/^(?:go|jump|seek) to (noon|(?:[01]?\d|2[0-3])(?::[0-5]\d)?(?: ?[ap]m)?)$/)
        if(hour){
          const raw=hour[1].replace('noon','12:00')
          const [h,m='0']=raw.replace(/ ?[ap]m$/,'').split(':')
          if(/[ap]m$/.test(raw)&&(+h===0||+h>12))return 'Use a clock time between 08:00 and 16:00.'
          const t=(/[ap]m$/.test(raw)?(+h%12)+(raw.endsWith('pm')?12:0):+h)+(+m)/60
          if(t<run.start||t>run.horizon)return 'Outside the available source range.'
          player.jump(t)
          return experience.sample(player.current()).axis!.summary
        }
      }else{
        if(/^(?:go|jump|seek) to (?:the )?(?:lh (?:peak|surge)|ovulation)$/.test(text)){
          player.jump(15)
          return 'Standardised LH reference day 15. '+experience.sample(player.current()).axis!.summary
        }
        if(/^(?:what|which) (?:phase|subphase)(?: is this| are we in)?$/.test(text))return state.axis.summary+'. '+state.axis.qualifier
      }
      if(!state.axis.matched){
        const part=requestedPlace(experience,text.replace(/^replay /,''))
        if(part&&['ovary','uterus','testis','prostate','steroid'].includes(part))
          return 'This reference shows blood and the receptor. Choose the '+(state.axis.kind==='cycle'?'female':'male')+' anatomy for that structure.'
      }
    }
    const guide=experience.guide?.(frame.body)??experience
    if(text.startsWith('replay ')) {
      const at={place:text.slice(7).replace(/ (?:at )?half speed$/,'').replace(/ (?:part|section)$/,''),rate:text.endsWith('half speed')?.5:1}
      const wanted=requestedPlace(guide,at.place)
      if(wanted && Object.hasOwn(guide.sections,wanted)) {
        player.replay(wanted,at.rate,now)
        return 'Replaying '+guide.places[wanted].toLowerCase()+' at '+at.rate+'×.'
      }
    }
    const target=requestedPlace(guide,text)
    if(target) {
      player.inspect(target)
      return experience.sample(player.current()).detail
    }
    if(/^(explain this|what is this|what(?:'s| is) (?:going on|happening)(?: here| now)?|how does this work|what changed here|why is this organ highlighted)$/.test(text))
      return state.detail
  }
  const field = run.channels[signal]
  const identify = (f: Field, value: number | null) => f.label + ' · ' + (value == null ? 'Unavailable' : value + ' ' + f.unit)
  const match = text.replace(/^(go|jump|seek) to (day|hour) (\d+(?:\.\d+)?)$/, '$1 to $3 $2').match(action)
  if (match) {
    const [, verb, amount, unit] = match
    const clocks: Record<string, ClockUnit> = { d: 'days', h: 'hours', m: 'minutes', s: 'seconds' }
    const clock = clocks[unit[0]] ?? 'percent'
    if ((clock === 'percent') !== (run.clock === 'percent')) return 'This source uses ' + run.clock + '.'
    const delta = Number(amount) * (clock === run.clock ? 1 : factors[clock] / factors[run.clock])
    const change = verb.startsWith('what')
    const t = change ? source - delta : delta
    if (t < run.start || t > run.horizon) return 'Outside the available source range.'
    if (!change) {
      player.jump(t)
      return 'Source position ' + t + ' ' + run.unit + '.'
    }
    const before = run.index(t)
    if (field.values[before] == null || values[signal] == null) return 'A reading is missing at one or both endpoints.'
    return field.label + ' · ' + field.values[before] + ' at ' + run.time[before] + ' ' + run.unit +
      ' to ' + values[signal] + ' at ' + sampled + ' ' + run.unit + ' (' + field.unit + ').'
  }
  const replay = text.match(/^replay(?: (?:the )?(?:full )?(run|recovery|peak))?(?: (?:at )?half speed)?$/)
  if (replay && Object.hasOwn(player.event.chapters, replay[1] ?? 'run')) {
    player.replay(replay[1] ?? 'run', text.endsWith('half speed') ? 0.5 : 1, now)
    return 'Replaying the same source.'
  }
  if (/^(?:what is (?:the )?(?:current )?(?:reading|value)(?: now)?|where am i|now)$/.test(text))
    return identify(field, values[signal]) + ' at ' + sampled + ' ' + run.unit + ' · ' + run.track.kind
  if (/^(compare|compare arms|compare groups)$/.test(text)) {
    const fields = run.fields.filter(f => f.group === field.group)
    if (fields.length < 2) return 'No second series for this signal.'
    return fields.map(f => identify(f, f.values[row])).join(' / ') + ' at ' + sampled + ' ' + run.unit
  }
  if (/^(source|what is the source|what does this show)$/.test(text)) return run.track.note + ' ' + player.event.entry.limit
  const target = text.replace(/^(?:show|track|inspect)(?: me)? (?:the )?/, '')
  const matches = run.fields.filter(f => [f.name, f.label].some(v => v && normalize(v) === target))
  if (matches.length === 1) {
    player.signal(matches[0].key)
    return identify(matches[0], values[matches[0].key]) + ' at ' + sampled + ' ' + run.unit
  }
  return recordingHelp
}
