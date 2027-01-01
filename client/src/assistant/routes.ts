import type { Player } from '#player'
import { replayRange } from '../player/replay.ts'
import { explainPassage } from '../simulation/exposure/detail.ts'

function resolver(player: Player) {
  const { event, cut } = player
  const body = player.current().body
  const clips = Object.keys(event.depiction?.clips ?? {})
  return (to: string, from?: string) => {
    const route = event.journey?.route?.(from, to, false)
    if (route && replayRange(event, cut, route[0], body)) return route[1]
    const id = clips.find(id => (id === to || id.endsWith('-to-' + to)) && (!from || id.startsWith(from + '-to-')))
    if (id) return explainPassage(id)
  }
}

export function passage(player: Player, to: string, from?: string) {
  return resolver(player)(to, from)
}

export function passages(player: Player, chapters: string[]) {
  const paths: Record<string, string[]> = {}
  if (!player.event.journey?.route && !player.event.depiction?.clips) return paths
  const explain = resolver(player)
  for (const to of chapters) {
    if (explain(to)) paths[to] = chapters.filter(from => from !== to && explain(to, from))
  }
  return paths
}
