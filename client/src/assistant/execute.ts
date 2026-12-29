import type { Player } from '#player'
import type { Intent } from './intent.ts'
import { follow } from './follow.ts'
import { directedFocus, inspectAtoms, molecularAnswer } from './molecular.ts'
import { orientation } from './orientation.ts'
import { measurement, timeAction } from './recording.ts'
import { passage } from './routes.ts'
import { sampleAnswer } from './solution.ts'
import { guide, replayRange } from '../player/replay.ts'

function detail(player: Player) {
  const { event } = player
  const frame = player.current()
  if (event.journey) return event.journey.detail(frame)
  const state = event.depiction?.sample(frame)
  if (!state) return event.views[frame.view]?.join(' · ')
  if ((state.molecular?.weight ?? 0) > .5 || state.cortical?.place) return state.cue + '. ' + state.detail
  const pose = state.medicine?.binding ?? state.binding
  if (pose && (state.medicine ?? state.visit)?.site === 'binding') return pose.name + ' · ' + pose.target + '. ' + state.detail
  return state.detail
}

function molecularTarget(player: Player, protein = false, replay = false) {
  const { event } = player
  if (event.journey) {
    const key = directedFocus(player)
    return replay ? key === 'cyp' ? 'transformation' : 'binding' : key
  }
  const frame = player.current()
  const state = event.depiction?.sample(frame)
  const current = state?.molecular
  const places = guide(event, frame.body)?.places
  if (current && current.weight > .5) return protein ? current.protein : replay ? current.chapter : current.stage
  if (places?.binding && (state?.medicine ?? state?.visit)?.site === 'binding') return 'binding'
  if (current?.nearby) return protein ? current.nearby.protein : current.nearby.chapter
  if (places?.[protein ? 'protein' : 'molecule']) return protein ? 'protein' : 'molecule'
  if (places?.binding) return 'binding'
}

function route(player: Player, intent: Intent, now: number) {
  const { event, cut } = player
  const { op, signal, rate = 1 } = intent
  const frame = player.current()
  if (signal != null && !Object.hasOwn(event.signals, signal)) throw RangeError('That measurement is unavailable.')
  const target = op === 'replayMolecular' ? molecularTarget(player, false, true) :
    op === 'molecular' || op === 'protein' ? molecularTarget(player, op === 'protein') : intent.target
  if (!target) throw RangeError('Choose an available view.')
  if (op === 'replay' || op === 'replayMolecular') {
    if (!replayRange(event, cut, target, frame.body)) throw RangeError('That chapter is outside this edit.')
    player.replay(target, rate, now)
    if (signal) player.signal(signal)
    const name = event.views[target]?.[0] ?? event.chapters[target] ?? target.replaceAll('-', ' ')
    return 'Replaying ' + name + ' at ' + rate + '×.'
  }
  player.inspect(target)
  if (signal) player.signal(signal)
  return detail(player)
}

export function execute(player: Player, intent: Intent, now: number): string {
  const { op, rate, target, from } = intent
  if (rate != null && ![.5, 1, 2].includes(rate)) throw RangeError('Choose 0.5×, 1× or 2×.')
  const { event, clock } = player
  const frame = player.current()
  const sample = sampleAnswer(player, intent, now)
  if (sample) return sample
  const state = event.depiction?.sample(frame)
  switch (op) {
    case 'restore':
      if (!player.marked) return 'There is no saved moment in this run.'
      player.restore()
      return 'Returned to the saved moment.'
    case 'resume': player.play(now); return ''
    case 'pause': clock.pause(); return ''
    case 'speed':
      if (rate == null) throw RangeError('Choose a speed.')
      clock.speed(rate, now)
      return 'Film speed is ' + rate + '×. Press Play to continue.'
    case 'next': case 'advance': case 'follow': return follow(player, intent, now)
    case 'position': case 'markers': case 'redCells': {
      const answer = orientation(op, event, frame, state)
      if (answer) return answer
      break
    }
    case 'explain': return detail(player)
    case 'inspect': case 'replay': case 'replayMolecular': case 'molecular': case 'protein': return route(player, intent, now)
    case 'atoms': {
      const answer = inspectAtoms(player)
      if (answer) return answer
      break
    }
    case 'colors': case 'evidence': case 'reference': case 'distance': {
      const answer = molecularAnswer(op, frame, state) ?? (op === 'colors' ? orientation('markers', event, frame, state) : undefined)
      if (answer) return answer
      break
    }
    case 'passage': {
      const answer = target && passage(player, target, from)
      if (answer) return answer
      break
    }
    case 'seek': case 'change': return timeAction(player, intent)
    case 'faster': case 'slower':
      if (event.track) break
      player.compare(op === 'faster' ? 3 : 8)
      return 'Both models share the same elapsed time. Only the half-life changes.'
    case 'current': case 'signal': case 'compare': case 'peak': case 'location': case 'source':
    case 'balance': case 'allocation': case 'largest': case 'products': case 'method': case 'clearance': case 'phase': case 'landmark': {
      const answer = measurement(player, intent)
      if (answer) return answer
      break
    }
  }
  throw RangeError('That action is unavailable in this view.')
}
