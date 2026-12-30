import { comparison,isolated,matchesField,sampleKey,volumeSampler } from '../simulation/molecular/solution.ts'
import type { Experience } from '#events'
import type { Readings } from '#simulation'
import type { Bookmark, Plan, Playback, Snapshot, Tracking } from './types.ts'
import { destinations,replayRange } from './replay.ts'
import { persistence } from './snapshot.ts'
import { transport } from './clock.ts'

const neutral = Object.freeze({ yaw: 0, pitch: 0, zoom: 1 })

export function session(event: Experience, plan: Plan, saved?: Snapshot) {
  if (saved) event=event.revision?.(saved.source)??event
  const { horizon, halfLife, body } = plan
  if (event.id !== plan.event || plan.route !== event.route || !event.references.includes(body))
    throw RangeError('Unsupported event, route or reference.')
  const run = event.model(halfLife ?? undefined, horizon)
  if (event.track && ((plan.selection ?? 0) !== event.selection || plan.horizon !== run.horizon))
    throw RangeError('Run does not match the selected source.')
  const peak='brainPeak' in run?run.brainPeak:undefined
  const record=saved&&!run.track?{id:run.id,source:saved.source}:undefined
  const edit=event.journey?.edit?.(plan,peak,record)
  const cut=edit?.cut??event.direct(plan,peak)
  const clock = transport(cut.seconds)
  const state: Playback = {
    run, body, comparison: null, signal: event.track ? event.initialSignal : Object.keys(event.signals)[0],
    pose: neutral, view: null, chart: !event.depiction && !event.motion && !!event.track, clip: null,
  }
  if (plan.signal != null) signal(plan.signal)
  const sampler=event.solutes&&volumeSampler(event.solutes,event.signals,run,event.depiction?.regional)
  const volumeKey=()=>sampleKey(state.clip?.chapter,event.solutes)
  const solute=()=>isolated(state.clip?.chapter,event.specimens)
  const sampling=()=>!!(volumeKey()||solute())
  const storage = persistence(event,plan,run,cut,edit?.edition)
  let mark: Bookmark | null = null
  let rejoinAt:number|undefined
  if (saved) {
    const restored = storage.load(saved)
    const { film, rate, ...position } = restored.position
    Object.assign(state, position)
    clock.seek(film)
    clock.speed(rate)
    mark = restored.mark
  }
  function read(film: number, guided: boolean) {
    const clip = guided ? null : state.clip
    const frame = cut.frame(film, film === clip?.end)
    const source = frame.minutes
    const row = run.index?.(source) ?? 0
    const values=run.at(source) as Readings
    const key=clip && volumeKey()
    return {
      ...frame, source, row, sampled: run.time?.[row] ?? source,
      ...state, clip,
      view: guided ? frame.shot.id : state.view ?? frame.shot.id,
      inspecting: !guided && state.view !== null,
      values,solute:guided ? undefined : solute(),volume:key?sampler?.read(key,values,source):undefined,
      via:clip?.field?sampler?.read(clip.field,values,source):undefined,
      other: state.comparison?.at(source),
      ...clock.playing&&film===rejoinAt?{rejoin:true}:{},
      playing: clock.playing,
      rate: clock.rate,
    }
  }
  const current = () => read(clock.film, false)
  const frameAt = (film: number) => read(film, true)
  function bookmark() {
    clock.pause()
    mark ??= { ...state, film: clock.film, rate: clock.rate }
  }
  function restore() {
    if (!mark) return
    const { film, rate, ...saved } = mark
    clock.seek(film)
    clock.speed(rate)
    Object.assign(state, saved)
    mark = null
  }
  function seek(film: number) {
    clock.seek(film)
    if(!sampling())state.clip = null
    state.view = null
    state.pose = neutral
  }
  function jump(minutes: number) {
    const film = cut.seek(minutes, clock.film)
    bookmark()
    if (film !== clock.film) seek(film)
  }
  function step(direction: number) {
    if (!run.time) return
    const { row, source } = current()
    const offset = direction < 0 && source > run.time[row] ? 0 : Math.sign(direction)
    const next = Math.min(run.time.length - 1, Math.max(0, row + offset))
    seek(cut.seek(run.time[next]))
  }
  function play(now: number) {
    rejoinAt=undefined
    if (state.clip && !sampling() && clock.film >= state.clip.end) state.clip = null
    if (state.view) state.pose = neutral
    state.view = null
    clock.play(now, state.clip?.end)
  }
  function replay(chapter: string, rate: number, now: number) {
    const range = replayRange(event,cut,chapter,state.body)
    if (!range) throw RangeError('Chapter outside this edit.')
    bookmark()
    seek(range.start)
    if (event.journey || event.depiction) state.chart = false
    state.clip = Object.freeze({ chapter, end: range.end })
    clock.speed(rate)
    play(now)
  }
  function follow(now:number,options:{chapter?:string,from?:string,tracking?:Tracking,rate?:number,restart?:boolean}={}){
    const {chapter,from,rate=clock.rate,tracking='through',restart=false}=options
    if(![.5,1,2].includes(rate))throw RangeError('Invalid follow speed')
    const origin=from?replayRange(event,cut,from,state.body):undefined
    if(from&&!origin)return 'missing'
    const at=origin?.start??(restart?0:clock.film)
    const choices=chapter?destinations(event,cut,chapter,state.body,tracking):[]
    const range=choices.find(s=>origin?s.start>origin.start:s.end>at)
    if((chapter&&!choices.length)||(from&&!range))return 'missing'
    if((chapter&&!range)||at>=cut.seconds)return 'past'
    bookmark()
    state.clip=chapter&&range?Object.freeze({chapter,end:range.end,tracking}):null
    state.view=null
    state.pose=neutral
    state.chart=false
    clock.seek(at)
    clock.speed(rate)
    play(now)
    if(!restart&&!origin)rejoinAt=at
    return 'playing'
  }
  function sample(key:string,single=false,deposit?:string,field?:string) {
    const chapter=(single?'solute-':'sample-')+key
    if(field!==undefined&&(deposit!==undefined||!matchesField(chapter,field,event.solutes)))throw RangeError('Mismatched sample field')
    if(deposit!==undefined&&!comparison(chapter,deposit,event.specimens))throw RangeError('Mismatched molecular comparison')
    if(!sampleKey(chapter,event.solutes)&&!isolated(chapter,event.specimens))throw RangeError('No sample for this signal')
    bookmark()
    state.view=null
    state.chart=false
    state.clip=Object.freeze({chapter,end:cut.seconds,...deposit?{deposit}:{},...field?{field}:{}})
    state.pose=neutral
  }
  function inspect(view: string, atomic=false) {
    const local=event.depiction?.guide?.(state.body)
    if (local&&!Object.hasOwn(local.places,view)) throw RangeError('Structure unavailable on this reference')
    if (!Object.hasOwn(event.views, view)) throw RangeError('Unknown view')
    bookmark()
    if(sampling())state.clip=null
    state.view = view
    state.pose = atomic ? Object.freeze({...neutral,atomic:true}) : neutral
    state.chart = false
  }
  function compare(value: number | null) {
    if (event.track) throw RangeError('Choose a recorded arm within this signal.')
    const branch = value == null ? null : event.model(value, horizon)
    bookmark()
    state.comparison = branch
  }
  function reference(value: string) {
    if ((value !== 'female' && value !== 'male') || !event.references.includes(value)) throw RangeError('Unknown reference')
    if(value===state.body)return
    const local=event.depiction?.guide?.(value)
    if(local){
      if(state.view&&!Object.hasOwn(local.places,state.view)){
        state.view=null
        state.pose=neutral
      }
      if(!sampling())state.clip=null
    }
    state.body = value
  }
  function signal(key: string) {
    if (!Object.hasOwn(event.signals, key)) throw RangeError('Unknown signal')
    state.signal = key
  }
  function orbit(yaw: number, pitch: number, zoom: number, dx = 0, dy = 0, x = 0, y = 0) {
    const pose = state.pose
    const next = Math.min(35, Math.max(0.5, pose.zoom * zoom))
    const bound = (n: number) => Math.max(-2, Math.min(2, n))
    const offset = 1 / pose.zoom - 1 / next
    const panX = bound((pose.panX ?? 0) + x * offset - dx / next)
    const panY = bound((pose.panY ?? 0) + y * offset - dy / next)
    state.pose = Object.freeze({
      ...pose.atomic?{atomic:true}:{},
      yaw: pose.yaw + yaw,
      pitch: Math.min(1.18, Math.max(-1.18, pose.pitch + pitch)),
      zoom: next, ...(panX || panY ? { panX, panY } : {}),
    })
  }
  return {
    event, cut, clock, current, frameAt, step, bookmark, restore, seek, jump, play, replay, follow,
    inspect, compare, reference, signal, orbit, sampler, sample,
    snapshot() { return storage.save({ ...state, film: clock.film, rate: clock.rate }, mark) },
    get marked() { return mark != null },
    clearBookmark() { mark=null },
    chart(enabled: boolean) { state.chart = enabled },
    reset() { state.pose = neutral },
  }
}
