import { create } from 'zustand'
import { execute, type Intent } from '#assistant'
import { prepareEvent } from '#events'
import { sceneAt } from '../player/place.ts'
import type { Body, Frame, Plan, Player, Snapshot } from '#player'
import { tourDepth } from '../viewer/atlas/journey.ts'
import { inspect, level, selectSystem, toDepth, view } from '../viewer/atlas/state.ts'
import { bindSync } from '#sync'
import { config } from '../config.ts'
import { narrator, type Caption } from '../narration/index.ts'
import { openRun, warmModels } from './prepare.ts'
import type { Mode } from './elements.ts'

const example = 'I just had my morning coffee. Show me the next eight hours in 90 seconds. Slow down when the caffeine reaches my brain.'

type Session = { player: Player, frame: Frame }
type State = (Session | { player?: undefined, frame?: undefined }) & {
  body: Body
  mode: Mode
  opening: boolean
  exploring: boolean
  details: boolean
  submitted: string
  prompt: string
  preview?: Plan
  asking: 'dock' | 'details' | false
  answer: string
  graphics: boolean
  assistant: boolean
  narration: boolean
  speech: boolean
  muted: boolean
  silent: boolean
  caption?: Caption
  sync: boolean
}

export const useHuman = create<State>(() => ({
  body:'female', submitted:'', details: false, mode: 'choose', exploring: false, asking: false, answer: '', graphics: false,
  assistant: false, narration: false, speech: false, muted: false, silent: false, sync: false,
  opening: true, prompt: example,
}))
export function cinematic(s: State) {
  return s.mode === 'readings' && s.graphics && !!s.player && !s.frame.chart && !!(s.player.event.subject || s.player.event.depiction)
}
export const state = useHuman.getState
export const update = useHuman.setState
let scheduled = 0
let sync: ReturnType<typeof bindSync> | undefined
const voice = narrator(redraw, () => update({ muted: true }))

export function dismissOpening() {
  const { opening, prompt } = state()
  if (opening) update({ opening: false, prompt: prompt === example ? '' : prompt })
}

export function primeVoice() {
  if (state().speech && !state().muted) voice.prime()
}

export function toggleVoice() {
  const { opening, silent, muted: wasMuted } = state()
  if (opening) return update({ muted: !wasMuted })
  if (silent) voice.retry()
  const muted = !silent && !wasMuted
  update({ muted, silent: false })
  if (muted) voice.pause()
  else primeVoice()
  redraw()
}

export function redraw() {
  if (!scheduled) scheduled = requestAnimationFrame(now => {
    scheduled = 0
    const viewer = state()
    const { player, mode } = viewer
    if (!player) return
    const guided = cinematic(viewer) && !!(player.event.journey || player.event.depiction)
    const narrating = guided && viewer.narration && !viewer.frame.inspecting && !viewer.frame.solute && !viewer.frame.volume
    const speak = viewer.speech && !viewer.muted
    const waiting = narrating && voice.prepare(player, viewer.frame, viewer.submitted, speak)
    const stalled = guided && !!(view().buffering || view().rejoining || view().error)
    if (stalled || waiting) player.clock.defer(now)
    else if(guided)player.clock.advance(now)
    else player.clock.tick(now)
    const frame = player.current()
    const caption = narrating ? voice.sync(frame, speak, stalled) : undefined
    if (!narrating) voice.pause()
    update({ frame, caption, silent: narrating && voice.unavailable })
    if (mode === 'readings') sync?.checkpoint(frame.playing)
    if (frame.playing) redraw()
  })
}

export function act<T>(change: (p: Player) => T, clear = true) {
  const { player } = state()
  if (!player) return
  const result = change(player)
  const frame = player.current()
  update({ frame, body: frame.body, ...(clear ? { answer: '' } : {}) })
  redraw()
  return result
}

export function choose(body: Body) {
  if (!state().player) return update({ body, answer: '' })
  act(p => { p.reference(body); p.reset() })
}

const localSites=new Map(Object.entries({
  heart:'heart',swallow:'esophagus',stomach:'stomach',gut:'small_intestine',absorption:'small_intestine',
  gland:'stomach',villus:'small_intestine',enterocyte:'small_intestine',sinusoid:'liver',conversion:'liver',hepatocyte:'liver',cyp:'liver',
  liver:'liver',lungs:'lung_l',airway:'bronchi',trachea:'trachea',mouth:'tongue',alveolus:'lung_l',
  kidney:'kidney_l',glomerulus:'kidney_l',tubule:'kidney_l',ureter:'ureter_l',bladder:'bladder',
  pancreas:'pancreas',islet:'pancreas',adrenal:'adrenal_l',medulla:'adrenal_l',
}))

export function explore() {
  const { player, mode, exploring } = state()
  if (!player) return
  if (mode === 'readings') {
    player.clock.pause()
    const { event } = player
    const frame = player.current()
    const { run,signal } = frame
    const place=sceneAt(event,frame)
    const region = event.track && run.track ? event.regions?.[run.track.groups[run.channels[signal].group].name] : undefined
    const focus=localSites.get(place)
    const vessels=['blood','plasma','artery','vein','infusion','portal','leukocyte','pressure','lipoprotein'].includes(place)
    const global=place==='run'||place==='body'
    selectSystem(focus?'all':vessels?'vessels':['fibre','muscle','forearm','junction'].includes(place)?'muscles':
      global&&region&&region!=='brain'?region:'all')
    if(event.journey&&tourDepth(frame)>.5)toDepth(tourDepth(frame))
    else if(['brain','csf','barrier'].includes(place)||global&&region==='brain')level('brain')
    else if(focus)inspect(focus)
    sync?.capture()
    update({ mode: 'choose', frame: player.current(), exploring: true, details:false })
  } else if (exploring) {
    update({ mode: 'readings', frame: player.current(), exploring: false })
  }
  redraw()
}

export function edit() {
  const { player, mode: current } = state()
  if (!player) return
  selectSystem('all')
  player.clock.pause()
  if (current === 'readings') sync?.capture()
  player.seek(0)
  player.chart(false)
  update({ mode: 'choose', exploring: false, details:false, preview:undefined, prompt:state().submitted, frame: player.current(), asking: false, answer: '' })
  requestAnimationFrame(() => document.getElementById('prompt')?.focus({ preventScroll: true }))
  redraw()
}

export function start(plan: Plan, saved?: Snapshot, travel?: Intent) {
  const player=openRun(plan,saved)
  const {event}=player
  if (!saved && travel && (travel.target || travel.rate)) {
    execute(player, { ...travel, op: 'follow' }, performance.now())
    player.clearBookmark()
  } else if (!saved) player.play(performance.now())
  const prompt = !saved ? state().prompt : !event.track
    ? event.name + ' for ' + plan.horizon + ' min in ' + plan.seconds + ' s' + (plan.focus ? ' focus on ' + plan.focus : '')
    : event.name + ' in ' + plan.seconds + ' s' + (plan.focus ? ' focus on ' + plan.focus : '')
  if (view().scale !== 'body' || view().system !== 'all' || view().focus || view().head) selectSystem('all')
  const frame = player.current()
  update({ body: frame.body, player, frame, opening: false, exploring: false, details:false, asking: false, answer: '', mode: 'readings', submitted:prompt, prompt:'', preview:undefined, caption: undefined, silent: false })
  if (!saved) sync?.capture()
  redraw()
}

export function bind() {
  const stop=warmModels()
  sync = bindSync({
    read: () => state().mode === 'readings' ? state().player?.snapshot() ?? null : null,
    prepare: (snapshot, signal) => prepareEvent(snapshot.plan.event, signal),
    restore: snapshot => { start(snapshot.plan, snapshot) },
    reset: () => { state().player?.clock.pause(); update({ mode: 'choose', exploring: false, asking: false }); redraw() },
  })
  void config.then(({ assistant, sync, speech, narration }) => update({ assistant, sync, speech, narration }))
  const unsubscribe = useHuman.subscribe((current, previous) => {
    if (current.body !== previous.body || current.prompt !== previous.prompt) sync?.cancelRestore()
    const left = current.mode === 'choose' && !current.exploring && (previous.mode === 'readings' || previous.exploring)
    if (current.player !== previous.player || current.body !== previous.body || left) voice.reset()
    else if (previous.frame?.playing && (!current.frame?.playing || !cinematic(current))) voice.pause()
  })
  const visibility = () => {
    if (document.hidden) {
      voice.pause()
      state().player?.clock.pause()
    }
    redraw()
  }
  document.addEventListener('visibilitychange', visibility)
  redraw()
  return () => {
    unsubscribe()
    voice.reset()
    stop?.()
    sync?.destroy()
    document.removeEventListener('visibilitychange', visibility)
    cancelAnimationFrame(scheduled)
    scheduled = 0
  }
}
