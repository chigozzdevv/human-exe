import type { Entry, Interpretation } from '#events'
import type { Body } from '#player'
import { requestedPlace } from '../simulation/activity.ts'
import { molecularRequest } from '../simulation/molecular/terms.ts'
import { guide,recordedRange } from '../player/replay.ts'
import { directed, find, library, resolve, terms, tourFor } from '#events'
import { normalize, minutes } from './normalize.ts'

const question = /^(?:(?:show me|tell me|explain) )?what (?:happens|would happen) (?:(?:in|inside|to) (?:the |my )?(?:human )?body )?(?:after|during|when|if) /
const instruction = /^(?:show (?:me )?|simulate |watch |follow |track |explore |play |replay |trace )/
const intake = /^(?:drinking |drank |had |drink |oral )?(?:(?:a|1) cup of |(?:an?|the) |(\d+) ?mg (?:of )?)?(.+)$/
const filmLength = / (?:in|into|over) (\d+) *(?:s|secs?|seconds?)$/
const emphasis = / (?:but |and )?(?:slow down (?:when we reach |when it reaches |at |in |on )|focus on |zoom (?:in )?on |highlight )(?:the )?(.+)$/
const windowPattern = /^(?:(?:fit |compress |over |for |during )?(?:the )?(?:next )?(\d+) *(hours?|hrs?|h|minutes?|mins?|m)\b *)?(?:(?:into |in |play in )?(\d+) *(seconds?|secs?|s)\b *)?$/

function tourPlan(text: string, body: Body, target?:string, selected?: ReturnType<typeof directed>, label?: string): Interpretation {
  if (/[+\-−]|\d[.,]\d/.test(text)) return { error: 'Use unsigned whole durations.' }
  if (/\b(music|subtitles|sound effects)\b/.test(text))
    return { error: 'Only the built-in captions are available. Edit the request to continue.' }
  const drink = text.match(intake)
  const tour = selected ?? (drink && tourFor(drink[2]))
  const alias=drink && tour && [...tour.aliases,...label?[normalize(label)]:[]].sort((a,b)=>b.length-a.length)
    .find(term=>drink[2]===term||drink[2].startsWith(term+' '))
  if (!tour || !drink || !alias) return { error: 'Use one event name or alias. Combinations, custom routes and unsupported outcomes require an edit.' }
  if (drink[1] && alias !== tour.substance)
    return { error: 'The fixed amount refers to ' + tour.substance + '.' }
  if (drink[1] && drink[1] !== String(tour.parameters.dose))
    return { error: 'Only the fixed example amount is available for this run.' }
  const remaining = drink[2].slice(alias.length).trim()
  const match = remaining.match(windowPattern)
  if (!match) return { error: 'Unsupported request after “' + alias + '”. Use one time window, film length and focus.' }
  const [, amount, unit, length] = match
  const key=target&&molecularRequest(target)?'molecule':target
  const focus = key && Object.hasOwn(tour.focusAliases, key) ? tour.focusAliases[key] : null
  if (target && !focus) return { error: 'Choose one organ or molecular stage shown in this run.' }
  const plan = Object.freeze({
    body, event: tour.id, route: tour.route, halfLife: tour.parameters.default,
    horizon: amount ? minutes(amount, unit) : tour.parameters.defaultMinutes, seconds: length ? Number(length) : 30, focus,
  })
  try {
    tour.direct(plan)
    return { plan }
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

function matchTerm<T>(choices: Record<string, T> | undefined, term: string) {
  return choices && Object.entries(choices).find(([key]) => normalize(key) === term)?.[1]
}

const names = new Map<string, Set<Entry>>()
for (const entry of library.values()) {
  for (const name of terms(entry)) {
    const key = normalize(name)
    if (!key) continue
    if (!names.has(key)) names.set(key, new Set())
    names.get(key)!.add(entry)
  }
}

const verbs:Record<string,(entry:Entry)=>boolean>={
  drink:e=>['Drinks','Foods and meals'].includes(e.category),
  eat:e=>e.category==='Foods and meals',
  had:e=>['Drinks','Foods and meals'].includes(e.category),
  take:e=>['Medicines','Vitamins','Other supplements','Physical activities'].includes(e.category),
  swallow:e=>/^oral\b/i.test(e.route),
  inhale:e=>/^inhaled\b/i.test(e.route??''),
  inject:e=>/injection|^intravenous|^subcutaneous/i.test(e.route??''),
  apply:e=>e.route==='transdermal',
  use:e=>['Nicotine products','Medicines'].includes(e.category),
}
const actions:Record<string,string>={
  drinking:'drink',drank:'drink',eating:'eat',ate:'eat',taking:'take',took:'take',taken:'take',
  inhaling:'inhale',inhaled:'inhale',injecting:'inject',injected:'inject',applying:'apply',applied:'apply',
  using:'use',used:'use',swallowed:'swallow',swallowing:'swallow',
}

function describe(raw:string){
  const command=raw.replace(/^(?:please )?(?:(?:can|could|would) you (?:please )?)?/,'')
  const text=command.replace(question,'').replace(instruction,'')
    .replace(/^(?:the )?(?:effects? of|journey of) /,'')
    .replace(/^i(?:'m|'ve| am| have)? (?:just )?/,'')
  const route=/^(?:follow|track|trace|show|watch) /.test(command)
  if(!route)return {text,whole:false}
  const path=text.replace(/ (?:all the way )?through (?:the |my )?(?:whole )?(?:human )?body(?= |$)/,'')
    .replace(/ from (?:the )?start to (?:the )?finish(?= |$)/,'')
  if(/^(?:follow|track|trace) /.test(command)){
    const base=path.replace(/^(?:an?|the) /,'')
    const length=base.match(filmLength)
    const name=length?base.slice(0,length.index):base
    if(!names.has(name)){
      const trip=name.match(/^(.+?) ((?:from .+? )?(?:to|into|through) [a-z].*)$/)
      if(trip&&names.has(trip[1]))return {text:trip[1]+(length?.[0]??''),whole:true,follow:'follow it '+trip[2]}
    }
  }
  return {text:path,whole:path!==text}
}

export function interpret(raw: string, body: string, selection?: number): Interpretation {
  if (typeof raw !== 'string' || raw.length > 480 || (body !== 'female' && body !== 'male'))
    return { error: 'Choose a body and describe one event in up to 480 characters.' }
  const request=normalize(raw)
  const focus=request.match(emphasis)
  const {text,whole,follow}=describe(focus?request.slice(0,focus.index):request)
  const result=eventPlan(text,body,whole,selection,focus?.[1])
  return follow&&result.plan?{...result,follow}:result
}

function eventPlan(text:string,body:Body,whole:boolean,selection?:number,emphasize?:string):Interpretation{
  const base=text.replace(/^(?:an?|the) /,'')
  const duration = base.match(filmLength)
  const request = duration ? base.slice(0, duration.index) : base
  const target = request.match(/^(.+?) (?:during|after|for) (.+)$/)
  const name = target && !names.has(request) && !tourFor(target[1].split(' ')[0]) ? target[2] : request
  const action = name.split(' ')[0]
  const verb = Object.hasOwn(actions,action)?actions[action]:action
  const accepts = !names.has(name)&&Object.hasOwn(verbs,verb)&&verbs[verb]
  const term = accepts ? name.slice(action.length + 1).replace(/^(a|an|the|my|some) /, '') : name
  const matches = names.get(term)
  if (!matches) return tourPlan(text, body, emphasize)
  if (matches.size !== 1) {
    const choices = new Intl.ListFormat('en', { type: 'disjunction' }).format([...matches].map(e => e.name))
    return { error: 'Choose one event. Try ' + choices + '.' }
  }
  const [entry] = matches
  const definition = find(entry.id)
  if (definition.kind === 'directed') return tourPlan(text, body, emphasize, directed(entry.id), whole ? entry.name : undefined)
  const options = definition.kind === 'recorded' ? definition : null
  if (accepts && (!accepts(entry) ||
      (verb.startsWith('drink') && entry.category !== 'Drinks' && !options?.drinkable && !options?.portions)))
    return { error: 'Use the supported preparation or route for ' + entry.name + '.' }
  if (definition.kind === 'evidence') return { entry, error: 'Research only · ' + entry.name + ' · ' + definition.missing + ' · ' +
    [entry.route, entry.focus, entry.evidence, entry.gap, entry.limit].filter(Boolean).join(' ') }
  const seconds = duration ? Number(duration[1]) : 30
  if (!Number.isInteger(seconds) || seconds < 10 || seconds > 120)
    return { entry, error: 'Choose 10–120 whole seconds of film.' }
  const { preparations, signals } = definition
  const specified = matchTerm(preparations, term)
  selection = specified ?? selection ?? definition.defaultRun ?? 0
  if(accepts&&options?.portions&&verb==='drink'&&!options.portions[selection]?.liquid)
    return {entry,error:'Choose a liquid preparation for this request.'}
  const track = entry.tracks[selection]
  if (!Number.isInteger(selection) || !track) return { entry, error: 'Choose an available run.' }
  let chapter:string|undefined
  if(emphasize){
    const event=resolve(entry.id,selection)
    chapter=requestedPlace(guide(event,body),emphasize)
    if(!chapter||!recordedRange(event.depiction,chapter,body))
      return {entry,error:'That focus is outside this run.'}
  }
  const focus = name !== request ? target![1] : matchTerm(signals, term)
  let signal
  if (focus) {
    const candidates: string[] = []
    track.groups.forEach((group, g) => {
      if (normalize(group.name) === focus) candidates.push(g + '-0')
      else group.series.forEach((line, i) => {
        if (line.name && normalize(line.name) === focus) candidates.push(g + '-' + i)
      })
    })
    if (candidates.length !== 1) return { entry, error: 'Select one supported signal for ' + entry.name + '. Combinations are unavailable.' }
    signal = candidates[0]
  }
  return { entry, fixed: specified != null, plan: {
    signal, event: entry.id, body, route: entry.route, seconds, selection, horizon: track.time.at(-1)!,
    ...chapter?{focus:chapter}:{},
  } }
}
