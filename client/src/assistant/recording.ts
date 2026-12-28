import { namesSite } from '../simulation/sites.ts'
import { identifyStructure,molecularRequest } from '../simulation/molecular/terms.ts'
import { normalize } from './normalize.ts'
import { account } from '../simulation/exposure/balance.ts'
import { productBreakdown,productSummary } from '../simulation/exposure/products.ts'
import { allocation } from '../simulation/molecular/partition.ts'
import { amountsAnswer } from './balance.ts'
import { location } from './location.ts'
import { requestedPlace } from '../simulation/activity.ts'
import type { Player } from '#player'
import type { Field, ClockUnit } from '#simulation'
export const recordingHelp='Ask for the current value, a named signal, a comparison, a source time or the source.'
const factors = { seconds: 1, minutes: 60, hours: 3600, days: 86400, percent: 1 }
const action = /^(go to|jump to|seek to|what changed (?:in|over) the last) (\d+(?:\.\d+)?) *(d|days?|h|hours?|m|min|minutes?|s|seconds?|%|percent)$/

export function answerRecording(player: Player, text: string, now: number) {
  const frame=player.current()
  const { run, source, values, sampled, signal, row } = frame
  if (!run.track || !player.event.track) throw TypeError('Expected a recording')
  const identify = (f: Field, value: number | null) => f.label + ' · ' + (value == null ? 'Unavailable' : value + ' ' + f.unit)
  const fieldName = text.replace(/^(?:show|track|inspect)(?: me)? (?:the )?/, '')
  const matches = run.fields.filter(f => [f.name, f.label].some(v => v && normalize(v) === fieldName))
  const selectSignal=()=>{
    player.signal(matches[0].key)
    return identify(matches[0], values[matches[0].key]) + ' at ' + sampled + ' ' + run.unit
  }
  const experience=player.event.depiction
  if(experience) {
    const state=experience.sample(frame)
    if(identifyStructure(text)){
      if((state.molecular?.weight??0)>.5)return state.cue+'. '+state.detail
      const pose=state.medicine?.binding??state.binding
      if(pose&&(state.medicine??state.visit)?.site==='binding')return pose.name+' · '+pose.target+'. '+state.detail
      return state.detail
    }
    if(state.exposure?.amounts){
      const answer=amountsAnswer(state.exposure.amounts,text)
      if(answer)return answer
    }
    const balance=state.exposure?.disposition
    if(balance){
      const products=state.exposure?.products
      if(products){
        if(/^(?:(?:show|track) (?:me )?(?:the )?)?(?:products|metabolite breakdown|product breakdown|product balance|where are (?:the |my )?(?:metabolites|products)|what happens to (?:the )?(?:metabolites|products))$/.test(text))return productBreakdown(products)
        if(/^(?:how much.*(?:urine|bladder|kidney|excreted)|(?:renal|urinary) (?:clearance|recovery|excretion)|where (?:do|did) (?:the )?products go)/.test(text))
          return products.limits+' '+productSummary(products)
        if(/^(?:(?:show|explain) (?:me )?)?(?:product model|metabolite model|turnover|product turnover|how (?:did|do) you (?:calculate|model) (?:the )?(?:products|metabolites))$/.test(text))return products.method+' '+products.limits
      }
      if(/^(?:how much (?:has been|is|was) (?:cleared|removed|eliminated)|where did it go|mass balance|how much is left|how much remains)$/.test(text))
        return account(balance)
      if(state.molecular&&/^(?:show (?:me )?(?:the )?)?(?:metabolites|metabolism breakdown|clearance pathways|what did it turn into|how much was metabolized)$/.test(text)){
        const split=allocation(state.molecular.script,balance)
        if(split)return split
      }
    }
    const place=location(player.event,text,frame,state)
    if(place)return place
    if(state.axis){
      if(matches.length===1&&(fieldName===text||text.startsWith('track ')))return selectSignal()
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
    let selected:string|undefined
    function resolve(target:string,replay=false){
      const key=replay?target:target.startsWith('inspect ')?target.slice(8):undefined
      if(key&&Object.hasOwn(guide.places,key))return key
      const request=target.replace(/^(?:(?:show|follow|see|focus on|go to|zoom into|zoom in on|highlight|inspect|take me to)(?: me)? )?(?:the )?/,'')
      const protein=['enzyme','protein','protein structure','molecular target','active site','structural landmark'].includes(request)
      const current=state.molecular
      if(current&&(molecularRequest(request)||protein)){
        if(current.weight>.5)return protein?current.protein:replay?current.chapter:current.stage
        const site=state.medicine??state.visit
        if(guide.places.binding&&site?.site==='binding'&&(state.binding||state.medicine?.binding))return 'binding'
        if(current.nearby)return protein?current.nearby.protein:current.nearby.chapter
      }
      if(guide.places.binding){
        const site=state.medicine?.binding??state.binding
        if(site&&namesSite(site,target))return 'binding'
        for(const [key,model] of experience?.bindingSignals??[])if(namesSite(model,target)){
          selected=key
          return 'binding'
        }
      }
      const match=requestedPlace(guide,target.replace(/^(?:show me )?what(?:['’]s| is) happening at (?:the )?cellular level$/,'cellular level'))
      if(match==='change'&&state.molecular&&state.molecular.weight>.5&&state.molecular.change&&
        /^(?:(?:show|inspect)(?: me)? )?(?:the )?(?:bond changes?|reaction cent(?:er|re)|compare molecules|before and after)$/.test(target))
        return state.molecular.change
      return match
    }
    if(text.startsWith('replay ')) {
      const at={place:text.slice(7).replace(/ (?:at )?half speed$/,'').replace(/ (?:part|section)$/,''),rate:text.endsWith('half speed')?.5:1}
      const wanted=resolve(at.place,true)
      if(wanted && (Object.hasOwn(guide.sections,wanted)||Object.hasOwn(experience.clips??{},wanted))) {
        player.replay(wanted,at.rate,now)
        if(selected)player.signal(selected)
        return 'Replaying '+guide.places[wanted].toLowerCase()+' at '+at.rate+'×.'
      }
    }
    const target=resolve(text)
    if(target) {
      player.inspect(target)
      if(selected)player.signal(selected)
      const result=experience.sample(player.current())
      return result.molecular?.locked||result.cortical?.place?result.cue+'. '+result.detail:result.detail
    }
    if(/^(explain this|what is this|what(?:'s| is) (?:going on|happening)(?: here| now)?|how does this work|what changed here|why is this organ highlighted)$/.test(text))
      return state.detail
  }
  const field = run.channels[signal]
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
  if(matches.length===1)return selectSignal()
  return recordingHelp
}
