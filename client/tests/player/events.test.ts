import assert from 'node:assert/strict'
import { test } from 'node:test'
import { planFor } from '#assistant'
import { intentCatalog } from '../../scripts/intents.ts'
import { find, library, resolve, type EventFile } from '#events'
import { definitions, recordings } from '#data'
import type { Pathway } from '../../src/simulation/exposure/path.ts'
import { register } from '../../src/player/catalog.ts'

test('one event definition owns every catalog row and preserves the catalog order', () => {
  const files = Object.values(definitions) as EventFile[]
  assert.equal(files.length, 117)
  assert.equal(new Set(files.map(row => row.category)).size, 10)
  assert.deepEqual([...library.keys()], files.sort((a, b) => a.order! - b.order!).map(row => row.id))
  const used = new Set<string>()
  const coverage = { directed: 0, animated: 0, static: 0, chart: 0 }
  let runs = 0
  for (const { id, playback: definition } of files) {
    const entry = library.get(id)!
    const { tracks } = entry
    assert.equal(find(id), definition)
    assert.ok(tracks.length, id)
    if (definition.recording) used.add(definition.recording)
    const first = resolve(id)
    if (definition.kind === 'directed') coverage.directed++
    else if (first.depiction) coverage.animated++
    else if (first.subject) coverage.static++
    else coverage.chart++
    for (const i of tracks.keys()) {
      const event = resolve(id, i)
      assert.equal(event.id, id)
      if (event.track) {
        assert.equal(event.track, tracks[i])
        const recorded:Pathway[]|Pathway|undefined=definition.kind==='recorded'?definition.pathway:undefined
        const path:Pathway|undefined=Array.isArray(recorded)?recorded[i]:recorded
        assert.equal(event.initialSignal,path?.primary??'0-0')
        assert.ok(event.signals[event.initialSignal])
      }
      runs++
    }
  }
  assert.deepEqual(coverage, { directed: 2, animated: 115, static: 0, chart: 0 })
  assert.equal(runs, 146)
  assert.deepEqual(used, new Set(Object.keys(recordings)))
})

test('a new recording and definition register without a client module', () => {
  const path = 'environment/altitude.json'
  const file = definitions[path] as EventFile
  const recording = recordings[path] as { tracks: unknown[] }
  const id = 'example', key = 'environment/example.json'
  const example = { ...file, id, name: 'Example', playback: { ...file.playback, recording: key } }
  const data = { [key]: { id, tracks: recording.tracks } }
  const add = (changes: object) => register({ [key]: { ...example, playback: { ...example.playback, ...changes } } }, data)
  assert.equal(add({}).library.get(id)?.tracks, recording.tracks)
  assert.throws(() => register({ a: example, b: example }, data), /Duplicate definition/)
  assert.throws(() => register({ a: { ...example, id: 'wrong' } }, data), /mismatched recording/)
  assert.throws(() => add({ recording: 'no-file' }), /Missing/)
  assert.throws(() => add({ primary: 'Unknown signal' }), /Missing Unknown signal/)
  assert.throws(() => add({ defaultRun: 99 }), /Invalid default preparation/)
  assert.throws(() => add({ scene: { type: 'unknown' } }), /Unknown scene/)
  assert.throws(() => add({ model: 'unavailable' }), /Unsupported model/)
  const unplayable = { ...example, gap: 'No data', playback: { kind: 'evidence', missing: 'No data' } }
  assert.throws(() => register({ [key]: unplayable }, data), /Unknown playback/)
  assert.throws(() => find('unknown'), /Unknown event/)
})

test('preparations and signal names apply only to their own events', () => {
  const { male } = intentCatalog()
  for (const [id, entry] of library) {
    if (find(id).kind !== 'recorded') continue
    const runs = male.events[id].runs
    assert.equal(runs.length, entry.tracks.length)
    for (const [index, track] of entry.tracks.entries()) {
      assert.equal(planFor({event: id, selection: index}, 'male').selection, index)
      if (runs.length > 1) assert.equal(runs[index].name, track.title)
      assert.deepEqual(Object.keys(runs[index].signals), Object.keys(resolve(id, index).signals))
    }
  }
  for (const [event, signal] of [['melatonin','0-1'], ['melatonin','0-0'], ['altitude','2-0'], ['cold-water','1-0']]) {
    assert.equal(planFor({event, signal}, 'female').signal, signal)
    assert.throws(() => planFor({event, signal: 'missing'}, 'male'))
  }
  assert.equal(planFor({event: 'rice-beans'}, 'female').event, 'rice-beans')
})
