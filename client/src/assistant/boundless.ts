import { guide, replayChapters } from '../player/replay.ts'
import { sceneAt } from '../player/place.ts'
import type { Player } from '#player'

export function context(player:Player){
  const frame=player.current()
  const landmarks=guide(player.event,frame.body)?.places
  const places=player.event.journey?Object.keys(player.event.views).filter(k=>!['back','wide','end'].includes(k)):
    Object.keys(landmarks??{})
  return {
    event: player.event.id, substance: player.event.journey?.substance,
    places,labels:landmarks?Object.fromEntries(places.map(k=>[k,landmarks[k]])):undefined,
    time: frame.source, view: sceneAt(player.event,frame), unit: frame.run.unit || 'min',
    signals: Object.values(player.event.signals).map(([name]) => name),
    chapters: replayChapters(player.event,player.cut,frame.body),
  }
}

export async function direct(prompt: string, player?: Player, cancel?: AbortSignal): Promise<string> {
  const scene=player?context(player):undefined
  const timeout=AbortSignal.timeout(15000)
  const response = await fetch('/api/assistant', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, scene }),
    signal: cancel?AbortSignal.any([timeout,cancel]):timeout,
  })
  if (response.status === 422) throw Error('No single supported action matched. Try one event or playback request.')
  if (!response.ok) throw Error('Boundless is unavailable. Local controls still work.')
  const { command } = await response.json()
  if (!command || typeof command !== 'string') throw Error('No command received.')
  return command
}
