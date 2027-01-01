import { useEffect, useRef, useState } from 'react'
import { library } from '#events'
import { execute, planFor, type Intent, type Operation } from '#assistant'
import { direct } from '../assistant/boundless.ts'
import { validate } from '../assistant/validate.ts'
import { configure } from '../config.ts'
import { marks, replaceMark, type Mark } from '../assistant/corrections.ts'
import type { Player } from '#player'
import { destination } from '../viewer/atlas/request.ts'
import { cameraAction, retreat, selectSystem, useAtlas, view, visit } from '../viewer/atlas/state.ts'
import { act, explore, primeVoice, start, state, update, useHuman } from './store.ts'
import { identify } from './atlas.tsx'

const recent = new WeakMap<Player, Operation[]>()
const respond = (answer: string) => update({ answer })
type Edit = { prompt: string, spans: Mark[], mark: Mark }

function apply(intent: Intent) {
  const { body, mode, exploring } = state()
  const { op, target, event } = intent
  if (op === 'start' && event) {
    const plan = planFor({ ...intent, event }, body)
    start(plan, undefined, intent)
    return ''
  }
  if (op === 'identify') return identify(view())
  if (op === 'closer' || op === 'wider') {
    if (mode === 'readings') act(p => p.orbit(0, 0, op === 'closer' ? 1.35 : 1 / 1.35))
    else cameraAction(op === 'closer' ? 'in' : 'out')
    return ''
  }
  if (op === 'anatomy' || op === 'back' || op === 'reset') {
    const place = target && destination(target, body)
    if (op === 'anatomy' && !place) throw RangeError('That structure is unavailable on this model.')
    if (mode === 'readings') explore()
    if (place) visit(place)
    else if (op === 'back') retreat()
    else { selectSystem('all'); cameraAction('reset') }
    return ''
  }
  if (mode !== 'readings' && !exploring) throw RangeError('Start a simulation first.')
  if (exploring) explore()
  return act(p => execute(p, intent, performance.now()))
}

export function useChat(active: boolean) {
  const input = useRef<HTMLTextAreaElement>(null)
  const pending = useRef<AbortController | null>(null)
  const [loading, setLoading] = useState(false)
  const [spans, mark] = useState<Mark[]>([])
  const [edits, remember] = useState<Edit[]>([])
  const answer = useHuman(s => active ? s.answer : '')
  const [confirmation, confirm] = useState<Intent>()
  const player = useHuman(s => s.player)
  const body = useHuman(s => s.body)
  const preview = useHuman(s => s.preview)
  const prompt = useHuman(s => s.prompt)
  const revision = useAtlas(s => s.revision)
  const ready = useHuman(s => s.assistant)
  const entry = confirmation?.event && preview ? library.get(confirmation.event) : undefined

  function cancel() {
    pending.current?.abort()
    pending.current = null
    setLoading(false)
  }
  function change(value: string, remaining: Mark[] = [], history: Edit[] = []) {
    cancel()
    respond('')
    mark(remaining)
    remember(history)
    confirm(undefined)
    update({ prompt: value, preview: undefined })
  }
  function focusAt(pos: number) {
    requestAnimationFrame(() => {
      input.current?.focus({ preventScroll: true })
      input.current?.setSelectionRange(pos, pos)
    })
  }
  function replace(target: Mark, replacement: string) {
    const { value, remaining, caret } = replaceMark(prompt, spans, target, replacement)
    if (value.length > 480) return
    change(value, remaining, [...edits, { prompt, spans, mark: target }])
    focusAt(remaining[0]?.start ?? caret)
  }
  function undo() {
    const previous = edits.at(-1)
    if (!previous) return
    change(previous.prompt, previous.spans, edits.slice(0, -1))
    focusAt(previous.mark.start)
    return previous
  }
  useEffect(() => {
    cancel()
    mark([])
    remember([])
    confirm(undefined)
    if (active) update({ answer: '', preview: undefined })
    return () => pending.current?.abort()
  }, [player, body, active, revision])

  function choose(selection: number) {
    if (!confirmation?.event) return
    const intent = { ...confirmation, event: confirmation.event, selection }
    if (!validate(intent, body)) {
      respond('That preparation doesn’t support these settings. Choose another or edit the request.')
      return
    }
    update({ preview: planFor(intent, body), answer: '' })
    confirm(intent)
  }

  async function submit() {
    if (!active || pending.current || spans.length || !prompt.trim()) return
    primeVoice()
    const request = new AbortController()
    pending.current = request
    const { mode, exploring } = state()
    if (mode === 'readings') act(p => p.clock.pause(), false)
    const run = mode === 'readings' || exploring ? player : undefined
    const snapshot = run && JSON.stringify(run.snapshot())
    const atlas = view()
    const place = atlas.focus ?? atlas.artery ?? (atlas.head ? 'head' : atlas.scale === 'body' ? atlas.system : atlas.scale)
    const history = run ? recent.get(run) ?? [] : []
    setLoading(true)
    respond('')
    mark([])
    remember([])
    try {
      if (!ready) {
        const { assistant, narration, speech } = await configure()
        if (request.signal.aborted) return
        if (!assistant) throw Error('Chat is offline. Check the server connection.')
        update({ assistant, narration, speech })
        primeVoice()
      }
      const result = confirmation ? { intent: confirmation } :
        await direct(prompt, body, place, run, history, request.signal)
      if (request.signal.aborted || request !== pending.current) return
      const current = state()
      if (current.player !== player || current.body !== body || current.prompt !== prompt ||
        current.mode !== mode || current.exploring !== exploring || view().revision !== revision ||
        run && JSON.stringify(run.snapshot()) !== snapshot) {
        respond('The view changed. Send again from this moment.')
        return
      }
      if (result.issues) {
        const ranges = marks(prompt, result.issues)
        if (!ranges.length) throw Error('Try rephrasing that request.')
        mark(ranges)
        input.current?.focus({ preventScroll: true })
        input.current?.setSelectionRange(ranges[0].start, ranges[0].start)
        return
      }
      const { intent } = result
      if (intent.op === 'start' && intent.event && intent.selection == null && library.get(intent.event)!.tracks.length > 1) {
        const plan = planFor({ ...intent, event: intent.event }, body)
        update({ preview: plan })
        confirm({ ...intent, selection: plan.selection ?? 0 })
        return
      }
      const message = apply(intent)
      const activePlayer = state().player
      if (activePlayer) recent.set(activePlayer, intent.op === 'start' ? [intent.op] : [...history, intent.op].slice(-4))
      input.current?.blur()
      update({ prompt: '', preview: undefined })
      confirm(undefined)
      respond(message ?? '')
      if (!message) document.getElementById('scene')?.focus({ preventScroll: true })
    } catch (error) {
      if (request.signal.aborted || request !== pending.current) return
      if (error instanceof RangeError) {
        update({ preview: undefined })
        confirm(undefined)
      }
      respond(error instanceof TypeError || error instanceof DOMException ? 'Chat couldn’t connect. Try again.' :
        error instanceof Error ? error.message : 'Please try again.')
    } finally {
      if (pending.current === request) {
        pending.current = null
        setLoading(false)
      }
    }
  }
  const corrections = { completed: edits.length, replace, undo }
  return { input, prompt, spans, corrections, change, submit, loading, answer, respond, entry, selection: preview?.selection, choose, ready }
}
