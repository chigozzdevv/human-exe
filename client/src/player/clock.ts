import { engine } from '../simulation/engine.ts'
import type { Shot } from './types.ts'
function within(value: number, limit: number) {
  if (!Number.isFinite(value) || value < 0 || value > limit) throw RangeError('Outside timeline')
}

export function timeline(shots: Shot[], seconds: number, origin = 0) {
  if (!shots.length || !Number.isFinite(seconds) || seconds <= 0) throw RangeError('Invalid film')
  const total = shots.reduce((n, shot) => n + shot.weight, 0)
  let weight = 0, start = 0, from = origin
  const intervals = shots.map(shot => {
    const { weight: duration, to, easeOut = 0 } = shot
    if (!(easeOut >= 0 && easeOut <= 1)) throw RangeError('Invalid shot easing')
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(to) || to < from)
      throw RangeError('Invalid shot')
    weight += duration
    const end = weight === total ? seconds : weight * seconds / total
    const interval = Object.freeze({ ...shot, start, end, from, hold: from === to })
    start = end
    from = to
    return interval
  })
  const horizon = from
  function frame(film: number, ending = false) {
    within(film, seconds)
    const shot = intervals.find(s => film < s.end || (ending && film === s.end)) ?? intervals.at(-1)!
    const progress = (film - shot.start) / (shot.end - shot.start)
    const elapsed = progress + (shot.easeOut ?? 0) * progress * (1 - progress)
    const minutes = engine.source_time(shot.from, shot.to, elapsed)
    return { film, minutes, shot, progress }
  }
  function seek(minutes: number, cursor?: number) {
    if (!Number.isFinite(minutes) || minutes < origin || minutes > horizon) throw RangeError('Outside timeline')
    if (cursor != null && Math.abs(frame(cursor).minutes - minutes) < 1e-10) return cursor
    if (minutes === horizon) return seconds
    for (const shot of intervals) {
      if (minutes === shot.from) return shot.start
      if (minutes < shot.to) {
        const elapsed = (minutes - shot.from) / (shot.to - shot.from)
        const k = shot.easeOut ?? 0
        // Invert the shot easing without losing precision near the first frame.
        const progress = k ? 2 * elapsed / (1 + k + Math.sqrt((1 + k) ** 2 - 4 * k * elapsed)) : elapsed
        return shot.start + progress * (shot.end - shot.start)
      }
    }
    throw RangeError('Outside timeline')
  }
  return Object.freeze({ intervals: Object.freeze(intervals), seconds, horizon, frame, seek })
}

export function transport(duration: number) {
  let film = 0, rate = 1, anchor: number | null = null, base = 0, stop = duration
  let previous = 0, limit = Infinity, held=false
  function tick(now: number, maxAdvance = Infinity) {
    if (anchor == null) return film
    if(held) {
      anchor=previous=Math.max(previous,now)
      held=false
    }
    const next = base + Math.max(0, now - anchor) * rate / 1000
    // Bound catch-up after a stall so the viewer can still follow short stages.
    const elapsed = Math.max(0,now-previous)*rate/1000
    const advance = Number.isFinite(maxAdvance) ? Math.min(maxAdvance,elapsed*1.5) : Infinity
    film = Math.min(stop,Math.max(film,next),film+advance)
    previous = Math.max(previous,now)
    limit = maxAdvance
    if (film === stop) anchor = null
    return film
  }
  function advance(now:number) {
    return tick(now,Math.min(.11*rate,duration/60))
  }
  function play(now: number, end = duration) {
    within(end, duration)
    if (film >= end) film = 0
    base = film
    held=false
    anchor = previous = now
    limit = Infinity
    stop = end
  }
  function speed(value: number, now = performance.now()) {
    if (!Number.isFinite(value) || value <= 0) throw RangeError('Invalid rate')
    base = tick(now,limit)
    if (anchor != null) anchor = previous = now
    rate = value
  }
  function defer(now:number) {
    if(anchor==null)return
    anchor=previous=Math.max(previous,now)
    base=film
    held=true
    limit=0
  }
  function pause() {
    anchor = null
  }
  function seek(value: number) {
    within(value, duration)
    pause()
    film = value
  }
  return {
    get film() { return film },
    get rate() { return rate },
    get playing() { return anchor != null },
    tick, advance, play, speed, defer, pause, seek,
  }
}
