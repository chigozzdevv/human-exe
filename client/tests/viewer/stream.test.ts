import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planFor } from '#assistant'
import { library, resolve } from '#events'
import { session, type Body, type Player } from '#player'
import { stops } from '../../src/player/replay.ts'
import { transferSize } from '../../src/viewer/atlas/assets.ts'
import { resourceId, stream } from '../../src/viewer/atlas/stream.ts'

const fast = { limited: false, bytesPerSecond: 12_000_000 }
const slow = { limited: false, bytesPerSecond: 1_000_000 }
const saver = { ...slow, limited: true }

function start(event: string, body: Body, selection = 0, seconds = 30) {
  const plan = planFor({ event, selection, seconds }, body)
  assert.ok(plan)
  return session(resolve(event, selection), plan)
}

function at(player: Player, seconds: number, network = fast, preview = false) {
  const playing = player.clock.playing
  player.seek(seconds)
  if (playing && seconds < player.cut.seconds) player.play(0)
  const frame = player.current()
  return stream(player, frame, player.event.depiction?.sample(frame), network, transferSize, preview)
}

for (const body of ['female', 'male'] as const) {
  test('the ' + body + ' route follows the camera, playback speed, network and direct seeks', () => {
    const player = start('coffee', body)
    assert.deepEqual(at(player, 0).now, [])
    assert.deepEqual(at(player, 0, slow).ahead, [])
    assert.deepEqual(at(player, 0, saver, true).ahead, [])
    assert.ok(at(player, 0, slow, true).ahead.includes('brain'))
    player.play(0)
    assert.deepEqual(at(player, 0).ahead, [])
    assert.ok(at(player, 0, slow).prepare.includes('cortical'))
    assert.ok(at(player, 1, slow).ahead.includes('cortical'))
    assert.ok(at(player, 0, { ...fast, bytesPerSecond: 90_000_000 }).prepare.includes('renal-' + body))
    assert.deepEqual(at(player, 0, saver).prepare, [])
    assert.deepEqual(at(player, 0, saver).ahead, [])
    player.clock.speed(4, 0)
    assert.ok(at(player, 1).ahead.includes('brain'))
    player.clock.pause()
    const neural = at(player, 16, saver)
    assert.ok(neural.now.includes('cortical') && neural.now.includes('brain'))
    assert.deepEqual(neural.ahead, [])
    const renal = at(player, 26, saver)
    assert.ok(renal.now.includes('renal-' + body) && renal.now.includes('glomerulus'))
    assert.ok(!renal.now.includes('brain'))
    assert.ok(at(player, 10, saver).now.includes('chambers'))
    assert.ok(at(start('coffee', body, 0, 10), 0, fast, true).ahead.includes('chambers'))
    assert.ok(at(start('exercise', body), 16, saver).now.includes('muscle-' + body))
    assert.ok(at(start('rice', body), 26, saver).now.includes('lymph-' + body))
  })

  test('all ' + body + ' preparations stream verified packs using their actual chapter times', () => {
    let runs = 0
    for (const [id, event] of library) for (const selection of event.tracks.keys()) {
      const player = start(id, body, selection)
      const timeline = stops(player.event, player.cut, body)
      assert.ok(timeline.length, id)
      player.play(0)
      const seen = new Set<string>()
      for (const time of [0, ...timeline.map(s => (s.start + s.end) / 2), player.cut.seconds]) {
        const { now, prepare, ahead, candidates } = at(player, time, slow)
        const expected = new Set([...candidates].map(group => resourceId(group, body)))
        const queued = [...now, ...prepare, ...ahead]
        assert.equal(new Set(queued).size, queued.length, id)
        for (const key of queued) {
          assert.ok(expected.has(key) && transferSize(key) > 0, id + ' ' + key)
          seen.add(key)
        }
      }
      assert.ok(seen.size > 0, id)
      runs++
    }
    assert.equal(runs, 146)
  })
}
