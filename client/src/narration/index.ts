import type { Frame, Player } from '#player'
import { recording, speaker, wordTimes, type Recording } from './audio.ts'
import { score, type Score } from './score.ts'

type Line = { text: string, focus: string }
type Cue = Line & {
  start: number
  end: number
  times: number[]
  clip?: Recording
  loading?: boolean
  failed?: boolean
}
export type Caption = Line & { words: number, preparing?: boolean }
type Output = ReturnType<typeof speaker>

function cues(data: { lines: Line[] }, film: Score) {
  if (!Array.isArray(data.lines) || data.lines.length !== film.windows.length) throw Error('Missing captions')
  return data.lines.map(({ text, focus }, i): Cue => {
    if (typeof text !== 'string' || !text || text.length > 288 || typeof focus !== 'string') throw Error('Invalid caption')
    const start = film.windows[i - 1]?.end ?? 0
    const end = film.windows[i].end
    return { text, focus, start, end, times: wordTimes(text, (end - start) * .87) }
  })
}

function at(lines: Cue[], film: number) {
  const index = lines.findIndex(line => line.end > film)
  return index < 0 ? lines.length - 1 : index
}

function session(player: Player, prompt: string, redraw: () => void) {
  const controller = new AbortController()
  const { signal } = controller
  const body = player.current().body
  let lines: Cue[] = []
  let id: string | undefined
  let loading = true
  let unavailable = false
  let initial = true
  let failures = 0

  async function prepare() {
    try {
      const film = score(player, prompt)
      const response = await fetch('/api/narration', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(film),
        signal: AbortSignal.any([signal, AbortSignal.timeout(13000 + film.seconds * 75)]),
      })
      if (!response.ok) return
      const data = await response.json()
      lines = cues(data, film)
      if (typeof data.id === 'string' && /^[a-f0-9]{32}$/.test(data.id)) id = data.id
    } catch {
      // Keep the original scene cue if the narrator is offline.
    } finally {
      loading = false
      if (!signal.aborted) redraw()
    }
  }

  async function load(index: number) {
    const line = lines[index]
    if (!id || unavailable || !line || line.loading || line.clip || line.failed) return
    line.loading = true
    try {
      const response = await fetch('/api/narration/' + id + '/' + index, {
        method: 'POST', signal: AbortSignal.any([signal, AbortSignal.timeout(8500)]),
      })
      if (!response.ok || response.headers.get('content-type') !== 'application/octet-stream') {
        if (response.status === 404) id = undefined
        if ([401, 403, 404, 429, 503].includes(response.status)) unavailable = true
        throw Error('Speech unavailable')
      }
      const clip = recording(await response.arrayBuffer(), line.text, line.end - line.start)
      line.clip = clip
      line.times = clip.times
      failures = 0
    } catch {
      line.failed = true
      if (++failures >= 2) unavailable = true
    } finally {
      line.loading = false
      if (!signal.aborted) redraw()
    }
  }

  void prepare()
  return {
    player, body,
    abort: () => controller.abort(),
    get unavailable() {
      const active = lines[at(lines, player.clock.film)]
      return !loading && !active?.clip && (!id || unavailable || !!active?.failed)
    },
    retry() {
      if (!id) return false
      failures = 0
      unavailable = false
      initial = true
      for (const line of lines) line.failed = false
      return true
    },
    waiting(frame: Frame, speak: boolean) {
      if (loading) return speak
      if (!lines.length) return false
      const index = at(lines, frame.film)
      if (speak && id && !unavailable) {
        const horizon = Math.min(frame.clip?.end ?? Infinity, frame.film + 6 * frame.rate)
        for (let i = index; i < Math.min(lines.length, index + 3) && lines[i].start < horizon; i++) {
          const line = lines[i]
          if (!line.clip && !line.failed && !line.loading) void load(i)
        }
        if (initial && lines[index].loading) return true
      }
      initial = false
      return false
    },
    current(film: number) { return lines[at(lines, film)] },
  }
}

export function narrator(redraw: () => void, blocked: () => void, output: Output = speaker(blocked)) {
  let run: ReturnType<typeof session> | undefined
  let waiting = false
  function reset() {
    run?.abort()
    run = undefined
    waiting = false
    output.reset()
  }
  return {
    reset, pause: output.pause, prime: output.prime,
    get unavailable() { return !!run?.unavailable },
    retry() { if (!run?.retry()) reset() },
    prepare(player: Player, frame: Frame, prompt: string, speak: boolean) {
      if (run && (run.player !== player || run.body !== frame.body)) reset()
      if (frame.playing && !run) run = session(player, prompt, redraw)
      waiting = !!run && frame.playing && run.waiting(frame, speak)
      const clip = run?.current(frame.film)?.clip
      return waiting || !!clip && frame.playing && speak && output.starting(clip)
    },
    sync(frame: Frame, speak: boolean, stalled: boolean): Caption | undefined {
      const line = run?.current(frame.film)
      if (!line || waiting) {
        output.pause()
        return waiting ? { text: 'Preparing narration…', focus: '', words: 2, preparing: true } : undefined
      }
      let offset = Math.max(0, frame.film - line.start)
      if (!speak || !frame.playing || stalled || !line.clip) output.pause()
      else offset = output.play(line.clip, offset, frame.rate) ?? offset
      const next = frame.playing ? line.times.findIndex(time => time > offset) : -1
      return { text: line.text, focus: line.focus, words: next < 0 ? line.times.length : next }
    },
  }
}
