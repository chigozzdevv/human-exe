import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { find, resolve, library } from '#events'
import { recordings } from '#data'
import { pairedTracks } from '../src/simulation/recording.ts'
import type { Track } from '../src/simulation/types.ts'
import { isDeepStrictEqual } from 'node:util'
import sourceJson from '../../data/sources/studies.json' with { type: 'json' }
import protocols from '../../data/parameters/protocols.json' with { type: 'json' }

const sources: Record<string, { files: { file: string, sha256: string }[] }> = sourceJson
const recordingsById:Record<string,{clock:string,kind:string}[]>=protocols
const reviewed = [...library.values()].filter(e => e.status === 'model' || e.status === 'study')
const data = Object.fromEntries(reviewed.map(entry => [entry.id, entry]))
const ids = reviewed.map(entry => entry.id)
assert.equal(new Set(ids).size, 61)
assert.deepEqual(Object.keys(sources), ids)
const totals = { model: 0, study: 0, playable: 0, runs: 0, rows: 0, series: 0, missing: 0, hashes: 0 }
for (const id of ids) {
  const entry = data[id]
  assert.ok(entry.status === 'model' || entry.status === 'study')
  totals[entry.status]++
  assert.ok(entry.evidence && entry.limit && entry.terms && Object.keys(entry.refs).length)
  const playback = find(id)
  const meal = playback.kind === 'recorded' && playback.model === 'meal'
  if (meal) {
    assert.ok(entry.tracks.length > 0 && entry.tracks.length === playback.portions?.length)
    assert.ok(entry.tracks.every(t => t.kind === 'Nutrient model' && t.time.at(-1) === 480))
  } else if (entry.tracks.length) {
    assert.ok(playback.kind === 'recorded' && playback.recording)
    const raw=recordings[playback.recording] as {id:string,tracks:Track[]}
    assert.ok(isDeepStrictEqual({...raw,tracks:pairedTracks(raw.tracks)}, { id, tracks: entry.tracks }), id)
  } else assert.equal(playback.kind, 'evidence')
  for (const file of sources[id].files) {
    assert.match(file.sha256, /^[0-9a-f]{64}$/)
    if (process.argv.length <= 2) continue
    const paths = process.argv.slice(2)
    const found = paths.some(path => ['', 'nml-', 'pcm-', 'et-'].some(prefix => {
      try {
        const bytes = readFileSync(path + '/' + prefix + file.file)
        return createHash('sha256').update(bytes).digest('hex') === file.sha256
      } catch (e) {
        if (!(e instanceof Error && 'code' in e && e.code === 'ENOENT')) throw e
        return false
      }
    }))
    assert.ok(found, file.file)
    totals.hashes++
  }
  if (!entry.tracks.length) {
    assert.throws(() => resolve(id))
    continue
  }
  totals.playable++
  assert.ok(sources[id].files.length)
  for (const [i, track] of entry.tracks.entries()) {
    totals.runs++
    if (meal) {
      assert.ok(track.credit && track.note && track.groups.length)
      const event = resolve(id,i)
      assert.ok(event.track)
      const run = event.model()
      totals.rows += run.time.length
      totals.series += run.fields.length
      assert.ok(run.fields.every(field => field.values.every(n => n !== null && n >= 0)))
      continue
    }
    assert.ok(track.origin && track.credit && track.note && track.missing && track.terms)
    const { citation } = track
    assert.ok(citation && Object.values(entry.refs).includes(citation))
    if (citation.endsWith('.R'))
      assert.ok(sources[id].files.some(f => citation.endsWith('/' + f.file)))
    assert.equal(track.clock, recordingsById[id][i].clock)
    assert.equal(track.kind, recordingsById[id][i].kind)
    const event = resolve(id, i)
    assert.ok(event.track)
    const run = event.model()
    const cut = event.direct({ seconds: 30, horizon: run.horizon })
    totals.rows += run.time.length
    totals.series += run.fields.length
    for (const field of run.fields) {
      assert.ok(field.unit && field.label && field.values.length === run.time.length)
      assert.ok(new Set(field.values.filter(Number.isFinite)).size > 1)
      totals.missing += field.values.filter(x => x === null).length
    }
    for (const [row, t] of run.time.entries()) {
      assert.equal(cut.frame(cut.seek(t)).minutes, t)
      assert.deepEqual(Object.values(run.at(t)), run.fields.map(f => f.values[row]))
    }
  }
}
assert.equal(totals.model, 54)
assert.equal(totals.study, 7)
assert.equal(totals.playable,61)
const values = (id: string, i = 0, group = 0, arm = 0) => data[id].tracks[i].groups[group].series[arm].values
const close = (a: number | null | undefined, b: number | null | undefined, tolerance: number) =>
  assert.ok(a != null && b != null && Math.abs(a - b) <= tolerance, a + ' versus ' + b)
const exp = Math.exp
for (const [i, h] of data.metformin.tracks[0].time.entries()) {
  const k = 52.6 / 113
  close(values('metformin')[i], 500 / 113 * .41 / (.41 - k) * (exp(-k * h) - exp(-.41 * h)), 1e-7)
}
for (const id of ['liraglutide', 'semaglutide', 'metoprolol', 'metronidazole', 'empagliflozin'])
  close(values(id)[0], values(id).at(-1), 1e-6)
for (const [i, range] of [[0, [6.76, 24.2, .26, 1.24]], [1, [5.45, 19.8, .42, 1.82]]] as const) {
  const x = values('paracetamol', i)
  assert.ok(x.every(v => v !== null))
  const maximum = Math.max(...x), time = data.paracetamol.tracks[i].time[x.indexOf(maximum)]
  assert.ok(range[0] < maximum && maximum < range[1] && range[2] < time && time < range[3])
}
close(values('acarbose', 0, 0, 1)[1], 17.9, .5)
close(values('thc-vaporized')[0], 24.92, 2)
assert.equal(values('vitamin-d3', 0, 1)[0], 48)
assert.equal(values('melatonin')[4], null)
assert.equal(data.famotidine.tracks[0].time[0], 60)
assert.deepEqual(values('famotidine', 0, 0, 2), values('vonoprazan'))
console.log(totals)
