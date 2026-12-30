import assert from 'node:assert/strict'
import { test } from 'node:test'
import { planFor } from '#assistant'
import { library, resolve } from '#events'
import { session, type Player } from '#player'
import { narrator } from '../../src/narration/index.ts'
import { fit, recording, speaker, wordTimes, type Recording } from '../../src/narration/audio.ts'
import { score, type Score } from '../../src/narration/score.ts'

function film(event: string, seconds = 30, focus?: string) {
  const plan = planFor({ event, seconds, focus }, 'female')
  return session(resolve(event, plan.selection), plan)
}

function check(film: Score, player: Player) {
  let time = -Infinity, start = 0
  assert.ok(film.windows.length >= 2 && film.windows.length <= 20)
  assert.ok(['percent', 'minutes', 'hours', 'days', 'seconds'].includes(film.clock))
  assert.ok(film.unit.length <= 72)
  for (const w of film.windows) {
    assert.ok(w.end - start >= 2.5 && w.end - start <= 9)
    assert.ok(w.at >= time)
    assert.equal(w.at, +player.frameAt(w.end).source.toPrecision(7))
    assert.ok(w.scenes.length && w.scenes.length <= 4)
    assert.equal(new Set(w.scenes.map(s => s.site)).size, 1)
    assert.ok(!w.via || w.via.length <= 8 && w.via.every(cue => cue.length <= 112 && !/[<>\r\n]/.test(cue)))
    assert.ok(w.scenes.every(s => s.cue && s.site && s.site.length <= 80 && s.cue.length <= 112 && s.detail.length <= 230))
    for (const s of w.scenes) assert.doesNotMatch(s.site + s.cue + s.detail, /[<>\r\n]/)
    start = w.end
    time = w.at
  }
  assert.equal(start, player.cut.seconds)
  assert.ok(Buffer.byteLength(JSON.stringify(film)) < 49152)
}

test('the narrator follows the selected preparation on each reference without moving the film', t => {
  let count = 0
  for (const [id, entry] of library) for (const selection of entry.tracks.keys()) {
    for (const body of ['female', 'male'] as const) for (const seconds of [10, 30, 120]) {
      const plan = planFor({ event: id, selection, seconds }, body)
      const player = session(resolve(id, selection), plan)
      player.seek(seconds / 3)
      const before = player.snapshot()
      const film = score(player, 'Explain it simply.')
      assert.deepEqual(player.snapshot(), before)
      assert.equal(film.body, body)
      assert.equal(film.event, id)
      assert.equal(film.selection, selection)
      check(film, player)
      count++
    }
  }
  t.diagnostic(library.size + ' events across ' + count + ' combinations of preparation, body and film length')
})

test('camera emphasis changes the evidence and keeps portal delivery separate from brain perfusion', () => {
  const player = film('coffee', 30, 'brain')
  const request = score(player, 'Follow the caffeine')
  const portal = request.windows.find(w => w.scenes[0].site === 'portal')
  assert.ok(portal)
  assert.ok(portal.scenes.some(s => s.detail.includes('liver')))
  assert.ok(!portal.scenes.some(s => s.cue.includes('brain')))
  const supply = request.windows.find(w => w.scenes[0].site === 'plasma')
  assert.match(supply?.via?.join(' ') ?? '', /Right heart.*Lungs.*Left heart.*Carotid artery/)
  assert.ok(supply?.scenes.some(s => s.detail.includes('caffeine dissolved in the plasma')))
  const binding = request.windows.findIndex(w => w.scenes[0].site === 'receptor')
  assert.ok(binding > 0)
  assert.ok(request.windows[binding].scenes.every(s => s.molecular))
  assert.ok(request.windows[binding].scenes.some(s => s.detail.includes('A₂A receptor')))
  assert.match(request.ending.cue, /unchanged/)
  assert.ok(request.ending.detail.includes(player.frameAt(30).values.systemic!.toFixed(2)))
  assert.equal(request.windows[binding - 1].scenes[0].site, 'barrier')
  assert.equal(request.windows.filter(w => w.scenes[0].site === 'receptor').length, 1)
  assert.deepEqual(request.windows[binding].scenes.map(s => s.cue), ['A₂A · Adenosine', 'A₂A · Caffeine'])
  assert.ok(request.windows.find(w => w.scenes[0].site === 'plasma')?.scenes[0].cue.includes('Brain'))
  assert.notDeepEqual(request.windows, score(film('coffee'), request.prompt).windows)
  player.inspect('stomach')
  assert.deepEqual(score(player, request.prompt), request)
  assert.equal(player.current().view, 'stomach')
  for (const seconds of [10, 29, 45, 120]) {
    const p = film('rice', seconds)
    check(score(p, 'Follow the oxygen'), p)
  }
})

function sound() {
  const samples = new Int16Array(24000)
  samples.fill(500, 2400, 21600)
  return samples.buffer
}

test('word timing follows the recorded duration and excludes leading silence', () => {
  const text = 'Oxygen binds to hemoglobin.'
  const audio = recording(sound(), text, 4)
  assert.ok(audio.duration < 1 && audio.duration > .8)
  assert.equal(audio.blob.type, 'audio/wav')
  const medium = new Int16Array(24_000 * 3).fill(500).buffer
  const paced = recording(medium, text, 4)
  assert.ok(paced.speed < 1 && paced.speed >= .9)
  const adjusted = fit(paced, 3.05)
  assert.equal(adjusted.blob, paced.blob)
  assert.ok(adjusted.speed > paced.speed)
  assert.ok(adjusted.times.every((t, i) => Math.abs(t * adjusted.speed - paced.times[i] * paced.speed) < 1e-6))
  assert.ok(recording(medium, text, 2.5).speed > 1)
  for (const times of [audio.times, wordTimes(text, audio.duration)]) {
    assert.equal(times[0], 0)
    assert.equal(times.length, 4)
    assert.ok(times.every((n, i) => n < audio.duration && (!i || n > times[i - 1])))
  }
  assert.throws(() => recording(new ArrayBuffer(7), text, 3))
  assert.throws(() => recording(new ArrayBuffer(24000), text, 3))
})

const flush = () => new Promise<void>(resolve => setImmediate(resolve))

test('a long sentence borrows a little of the previous pause without pushing the camera off time', async t => {
  const player = film('coffee', 30, 'brain')
  const plan = score(player, 'Follow the drink.')
  const [first, second] = plan.windows
  const play = t.mock.fn((_clip: Recording, _offset: number, _rate: number) => undefined)
  const driver = narrator(() => {}, assert.fail, { play, pause() {}, starting: () => false, prime() {}, reset() {} })
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (init.body) return script(String(init.body))
    const index = Number(url.split('/').at(-1))
    const duration = plan.windows[index].end - (plan.windows[index - 1]?.end ?? 0)
    const samples = new Int16Array(24000 * (duration + (index ? .35 : -1))).fill(500)
    return new Response(samples.buffer, { headers: { 'Content-Type': 'application/octet-stream' } })
  })
  const prepare = () => driver.prepare(player, player.current(), 'Follow the drink.', true)
  player.play(0)
  prepare()
  await flush()
  prepare()
  await flush()
  for (const [offset, caption] of [[-.4, 'Scene number 0'], [-.3, 'Scene number 1']] as const) {
    player.seek(first.end + offset)
    player.play(0)
    assert.equal(prepare(), false)
    assert.equal(driver.sync(player.current(), true, false)?.text, caption)
  }
  const clip = play.mock.calls.at(-1)!.arguments[0]
  assert.ok(clip.speed < clip.duration / (second.end - first.end))
  assert.ok(clip.duration / clip.speed <= second.end - first.end + .35)
  assert.equal(player.current().film, first.end - .3)
  driver.reset()
})

test('dropped frames keep words in sync with audio and only a rewind repeats a line', async t => {
  const clip = recording(sound(), 'Oxygen enters the blood.', 4)
  const audio = {
    paused: true, currentTime: 0, ended: false, playbackRate: 1,
    removeAttribute() {}, load() {}, pause() { this.paused = true },
    play: t.mock.fn(async () => { audio.paused = false }),
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Audio')
  Object.defineProperty(globalThis, 'Audio', { configurable: true, value: function () { return audio } })
  const output = speaker(assert.fail)
  t.after(() => {
    output.reset()
    if (original) Object.defineProperty(globalThis, 'Audio', original)
    else Reflect.deleteProperty(globalThis, 'Audio')
  })
  output.play(clip, 0, 1)
  await flush()
  audio.currentTime = .65
  assert.equal(output.play(clip, .11, 1), .65)
  assert.equal(audio.currentTime, .65)
  Object.assign(audio, { ended: true, paused: true, currentTime: clip.duration })
  assert.equal(output.play(clip, .23, 1), clip.duration)
  output.play(clip, clip.duration - .005, 1)
  assert.equal(audio.play.mock.callCount(), 1)
  output.play(clip, 0, 1)
  assert.equal(audio.play.mock.callCount(), 2)
})

function script(body: string) {
  const request: Score = JSON.parse(body)
  return Response.json({
    id: '1'.repeat(32),
    lines: request.windows.map((_, i) => ({ text: 'Scene number ' + i, focus: 'Scene' })),
  })
}

test('pause, loading, seeking, mute and restart share the same recording and clock', async t => {
  const urls: string[] = []
  const play = t.mock.fn()
  const pause = t.mock.fn()
  const player = film('rice')
  let starting = false
  const driver = narrator(() => {}, assert.fail, { play, pause, starting: () => starting, prime() {}, reset() {} })
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    urls.push(url)
    return init.body ? script(String(init.body)) : new Response(sound(), { headers: { 'Content-Type': 'application/octet-stream' } })
  })
  const wait = (speak = true) => driver.prepare(player, player.current(), 'Follow rice', speak)
  assert.equal(wait(), false)
  assert.equal(urls.length, 0)
  player.play(0)
  assert.equal(wait(), true)
  await flush()
  assert.equal(wait(), true)
  await flush()
  assert.equal(wait(), false)
  driver.sync(player.current(), true, true)
  assert.equal(play.mock.callCount(), 0)
  const first = driver.sync(player.current(), true, false)!
  assert.equal(first.words, 1)
  assert.equal(play.mock.callCount(), 1)
  starting = true
  assert.equal(wait(), true)
  assert.equal(driver.sync(player.current(), true, false)?.text, first.text)
  starting = false
  assert.equal(wait(), false)
  player.clock.pause()
  assert.equal(driver.sync(player.current(), true, false)?.words, 3)
  assert.ok(pause.mock.callCount() > 0)
  player.seek(23)
  assert.notEqual(driver.sync(player.current(), true, false)?.text, first.text)
  const calls = urls.length
  player.play(20)
  wait(false)
  driver.sync(player.current(), false, false)
  assert.equal(urls.length, calls)
  player.seek(0)
  player.clock.speed(2)
  player.play(100)
  wait()
  driver.sync(player.current(), true, false)
  assert.equal(play.mock.calls.at(-1)?.arguments[2], 2)
  assert.equal(urls.filter(u => u.endsWith('/0')).length, 1)
  assert.equal(urls.filter(u => u === '/api/narration').length, 1)
  driver.reset()
})

test('prefetch respects the voice request limit and prioritizes a seek when capacity returns', async t => {
  const player = film('coffee')
  const driver = narrator(() => {}, assert.fail)
  const waiting = new Map<string, () => void>()
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (init.body) return script(String(init.body))
    await new Promise<void>(resolve => waiting.set(url, resolve))
    return new Response(sound(), { headers: { 'Content-Type': 'application/octet-stream' } })
  })
  const prepare = () => driver.prepare(player, player.current(), 'Follow the drink.', true)
  player.clock.speed(2)
  player.play(0)
  prepare()
  await flush()
  assert.ok(prepare())
  assert.equal(waiting.size, 4)
  player.seek(29)
  player.play(0)
  assert.ok(prepare())
  assert.equal(waiting.size, 4)
  const [key, release] = [...waiting][0]
  waiting.delete(key)
  release()
  await flush()
  assert.ok(prepare())
  assert.equal(waiting.size, 4)
  assert.ok([...waiting.keys()].at(-1)?.endsWith('/7'))
  for (const finish of waiting.values()) finish()
  await flush()
  assert.equal(prepare(), false)
  driver.reset()
})

test('the next passage is fetched early and a late line starts at its first word', async t => {
  const player = film('coffee', 30, 'brain')
  const plan = score(player, 'Follow the drink.')
  const next = plan.windows[3].end
  const play = t.mock.fn()
  const driver = narrator(() => {}, assert.fail, { play, pause() {}, starting: () => false, prime() {}, reset() {} })
  const fetched: string[] = []
  let deliver: (() => void) | undefined
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (init.body) return script(String(init.body))
    fetched.push(url)
    if (url.endsWith('/4')) await new Promise<void>(r => { deliver = r })
    return new Response(sound(), { headers: { 'Content-Type': 'application/octet-stream' } })
  })
  const prepare = () => driver.prepare(player, player.current(), 'Follow the drink.', true)
  player.play(0)
  assert.ok(prepare())
  await flush()
  prepare()
  await flush()
  player.seek(next - 12)
  player.play(0)
  assert.equal(prepare(), false)
  assert.ok(deliver)
  player.seek(next)
  player.play(0)
  assert.ok(prepare())
  assert.equal(driver.sync(player.current(), true, false)?.preparing, true)
  deliver()
  await flush()
  assert.equal(prepare(), false)
  assert.equal(driver.sync(player.current(), true, false)?.words, 1)
  assert.equal(fetched.filter(url => url.endsWith('/4')).length, 1)
  assert.equal(play.mock.calls.at(-1)?.arguments[1], 0)
  driver.reset()
})

test('a new reference cancels stale work and voice failures leave captions playable', async t => {
  const player = film('exercise')
  const driver = narrator(() => {}, assert.fail)
  let old: AbortSignal | undefined
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    if (!old) {
      old = init.signal!
      return new Promise<Response>((_, reject) => old!.addEventListener('abort', () => reject(old!.reason)))
    }
    return init.body ? script(String(init.body)) : new Response(null, { status: 429 })
  })
  const wait = () => driver.prepare(player, player.current(), 'Exercise', true)
  player.play(0)
  wait()
  player.reference('male')
  wait()
  assert.ok(old?.aborted)
  await flush()
  wait()
  await flush()
  assert.equal(wait(), false)
  assert.equal(driver.unavailable, true)
  assert.equal(driver.sync(player.current(), true, false)?.text, 'Scene number 0')
  driver.reset()
})

test('malformed scripts never start audio or block playback', async t => {
  const player = film('coffee')
  const driver = narrator(() => {}, assert.fail)
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ lines: [] }))
  player.play(0)
  driver.prepare(player, player.current(), 'Coffee', true)
  await flush()
  assert.equal(driver.prepare(player, player.current(), 'Coffee', true), false)
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(driver.sync(player.current(), true, false), undefined)
  driver.reset()
})

test('manual retry keeps the current time and reuses valid captions and recordings', async t => {
  const player = film('exercise')
  const play = t.mock.fn()
  const driver = narrator(() => {}, assert.fail, { play, pause() {}, starting: () => false, prime() {}, reset() {} })
  const calls: string[] = []
  let failed = true
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push(url)
    if (init.body) return script(String(init.body))
    if (failed && !url.endsWith('/0')) return new Response(null, { status: 429 })
    return new Response(sound(), { headers: { 'Content-Type': 'application/octet-stream' } })
  })
  const prepare = () => driver.prepare(player, player.current(), 'Exercise', true)
  player.play(0)
  prepare()
  await flush()
  prepare()
  await flush()
  assert.equal(driver.unavailable, false)
  player.seek(5)
  player.play(0)
  assert.equal(driver.unavailable, true)
  failed = false
  driver.retry()
  assert.equal(prepare(), true)
  await flush()
  assert.equal(prepare(), false)
  assert.equal(driver.unavailable, false)
  driver.sync(player.current(), true, false)
  assert.equal(play.mock.callCount(), 1)
  assert.equal(player.clock.film, 5)
  assert.equal(calls.filter(u => u === '/api/narration').length, 1)
  assert.equal(calls.filter(u => u.endsWith('/0')).length, 1)
  driver.reset()
})
