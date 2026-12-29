import type { Player } from '#player'
import { replayRange } from '../player/replay.ts'
import { explainPassage } from '../simulation/exposure/detail.ts'

export function passage(player: Player, to: string, from?: string) {
  const { event, cut } = player
  const body = player.current().body
  const route = event.journey?.route?.(from, to, false)
  if (route && replayRange(event, cut, route[0], body)) return route[1]
  const clips = Object.keys(event.depiction?.clips ?? {})
  const id = clips.includes(to) ? to : clips.find(id => id.endsWith('-to-' + to) && (!from || id.startsWith(from + '-')))
  if (id) return explainPassage(id)
}
