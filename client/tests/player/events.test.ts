import assert from 'node:assert/strict'
import { test } from 'node:test'
import { interpret } from '#assistant'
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
  const coverage = { directed: 0, animated: 0, static: 0, chart: 0, evidence: 0 }
  let runs = 0
  for (const { id, playback: definition } of files) {
    const entry = library.get(id)!
    const { tracks } = entry
    assert.equal(find(id), definition)
    if (definition.kind !== 'evidence' && definition.recording) used.add(definition.recording)
    if (definition.kind === 'evidence') {
      coverage.evidence++
      assert.equal(tracks.length, 0)
      assert.ok(entry.gap && Object.keys(entry.refs).length)
      assert.ok(interpret(id, 'female').error?.includes(definition.missing))
      assert.throws(() => resolve(id))
      continue
    }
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
  assert.deepEqual(coverage, { directed: 2, animated: 115, static: 0, chart: 0, evidence: 0 })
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
  assert.throws(() => add({ preparations: { bad: 99 } }), /Invalid preparation/)
  assert.throws(() => add({ scene: { type: 'unknown' } }), /Unknown scene/)
  assert.throws(() => add({ model: 'unavailable' }), /Unsupported model/)
  assert.throws(() => add({ kind: 'evidence', missing: 'no data' }), /Invalid evidence/)
  assert.throws(() => find('unknown'), /Unknown event/)
})

test('preparations and signal names apply only to their own events', () => {
  for (const id of library.keys()) {
    const event = find(id)
    if (event.kind !== 'recorded') continue
    for (const [term, index] of Object.entries(event.preparations ?? {})) {
      const result = interpret(term, 'male', 99)
      assert.equal(result.plan?.event, id, term)
      assert.equal(result.plan?.selection, index, term)
      assert.equal(result.fixed, true)
    }
  }
  assert.equal(interpret('Show me immediate release', 'female').plan?.signal, '0-1')
  assert.equal(interpret('sustained release', 'male').plan?.signal, '0-0')
  assert.equal(interpret('Track oxygen saturation during high altitude', 'male').plan?.signal, '2-0')
  assert.equal(interpret('Track core temperature during cold-water immersion', 'female').plan?.signal, '1-0')
  assert.equal(interpret('Drink aspirin', 'male').plan, undefined)
  assert.equal(interpret('rice', 'female').plan?.event, 'rice')
  assert.equal(interpret('Drink rice', 'male').plan,undefined)
  assert.equal(interpret('rice and beans', 'female').plan?.event, 'rice-beans')
})
