import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { archive, changes, definitions } from '#data'
import { catalog, library } from '#events'
import index from '../../assets/datasets.json' with { type: 'json' }
import { register } from '../../src/player/catalog.ts'
import { openArchive, type Tables } from '../../src/simulation/archive.ts'

async function read(hash: string): Promise<Partial<Tables>> {
  const bytes = readFileSync('dist/assets/data-' + hash + '.json')
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash)
  return JSON.parse(bytes.toString('utf8'))
}

test('the served packs preserve every input exactly once, including atomic coordinates and sample clocks', async () => {
  const seen = new Set<string>()
  assert.deepEqual(index.definitions, definitions)
  assert.deepEqual(index.resting, archive.resting)
  assert.deepEqual(index.changes, changes)
  const hashes = new Set(Object.values(index.groups).flat())
  const files = readdirSync('dist/assets').filter(file => file.startsWith('data-') && file.endsWith('.json'))
  assert.deepEqual(new Set(files), new Set([...hashes].map(hash => 'data-' + hash + '.json')))
  for (const hash of hashes) {
    const pack = await read(hash)
    for (const name of Object.keys(pack) as (keyof Tables)[]) {
      const source: Record<string, unknown> = archive[name]
      for (const [key, value] of Object.entries(pack[name]!)) {
        const label = name + '/' + key
        assert.ok(!seen.has(label), label)
        seen.add(label)
        assert.deepEqual(value, source[key], label)
      }
    }
  }
  for (const [table, rows] of Object.entries(archive)) {
    if (table === 'resting') continue
    for (const key of Object.keys(rows)) {
      if (table === 'vessels' && key.includes('-')) continue
      assert.ok(seen.has(table + '/' + key), table + '/' + key)
    }
  }
})

test('each cold selection restores its original runs without loading unrelated recordings or body data', async () => {
  for (const [id, { playback }] of catalog) {
    const requested = new Set<string>()
    const data = openArchive(index, async hash => {
      assert.ok(!requested.has(hash))
      requested.add(hash)
      return read(hash)
    })
    const events = register(definitions, data.recordings, data.load)
    assert.equal(events.catalog.size, catalog.size)
    assert.equal(events.library.size, 0)
    assert.equal(requested.size, 0)
    await events.prepareEvent(id)
    await events.prepareEvent(id)
    assert.equal(events.library.size, 1)
    assert.deepEqual(events.library.get(id), library.get(id), id)
    assert.deepEqual(Object.keys(data.recordings), playback.recording ? [playback.recording] : [])
    const transport = playback.recording && Object.hasOwn(archive.transports, playback.recording)
    assert.deepEqual(Object.keys(data.transports), transport ? [playback.recording] : [])
    assert.deepEqual(data.anatomy, {})
    assert.deepEqual(data.routes, {})
    assert.deepEqual(data.vessels, {})
  }
})

test('each body loads its own full atlas routes and keeps the smaller reference separate', async () => {
  for (const body of Object.keys(archive.anatomy)) {
    const data = openArchive(index, read)
    const id = 'anatomy-' + body
    await data.load(id)
    assert.deepEqual(data.anatomy, { [body]: archive.anatomy[body] })
    assert.deepEqual(data.routes, { [id]: archive.routes[id] })
    assert.deepEqual(data.vessels, {})
    await data.load('vessels-' + body)
    assert.deepEqual(data.vessels, { [body]: archive.vessels[body] })
    assert.deepEqual(data.routes[body], archive.routes[body])
    assert.deepEqual(data.recordings, {})
    assert.deepEqual(data.proteins, {})
  }
})

test('failed or cancelled downloads cannot publish partial data and shared files survive subsequent selections', async () => {
  const groups = { first: ['common', 'one'], second: ['common', 'two'] }
  let fault = true, common = 0
  const abort = new AbortController()
  const data = openArchive({ ...index, groups }, async id => {
    if (id === 'common') common++
    if (id === 'one' && fault) throw Error('Interrupted')
    if (id === 'two' && !abort.signal.aborted) abort.abort()
    return { transports: { [id]: true } }
  })
  await assert.rejects(data.load('first'), /Interrupted/)
  assert.deepEqual(data.transports, {})
  fault = false
  await data.load('first')
  await assert.rejects(data.load('second', abort.signal), { name: 'AbortError' })
  assert.deepEqual(data.transports, { common: true, one: true })
  await data.load('second')
  assert.deepEqual(data.transports, { common: true, one: true, two: true })
  assert.equal(common, 2)
  await assert.rejects(data.load('__proto__'), /Unknown dataset/)
})
