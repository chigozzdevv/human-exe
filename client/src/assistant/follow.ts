import type { Player } from '#player'
import { stops } from '../player/replay.ts'
import type { Intent } from './intent.ts'

export function follow(player: Player, request: Intent, now: number) {
  const { event, cut, clock } = player
  const { op, rate, through, from, target } = request
  let chapter = target
  if (op === 'next' || op === 'advance') {
    const next = stops(event, cut, player.current().body).find(stop => stop.start > clock.film + 1e-6)
    if (op === 'next' || !next) return next ? 'The next view is ' + next.label + '.' :
      clock.film >= cut.seconds ? 'This run has ended.' : 'This is the last part of the run.'
    chapter = next.id
  }
  const result = player.follow(now, { chapter, from, rate, tracking: !chapter || through ? 'through' : 'to' })
  if (result === 'missing') throw RangeError(from ? 'This run does not show those views in that order.' : 'That destination is outside this run.')
  if (result === 'past') throw RangeError(clock.film >= cut.seconds ? 'This run has ended. Ask to replay it.' :
    'That point has passed. Ask to replay that part.')
  return 'Following ' + event.name + ' at ' + clock.rate + '×.'
}
