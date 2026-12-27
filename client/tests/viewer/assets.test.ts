import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { loadPack } from '../../src/config.ts'

test('R2 keys pin the exact version and a bad response falls back to a verified local copy', async t => {
  const bytes = new Uint8Array([1, 2, 3, 4])
  const hash = createHash('sha256').update(bytes).digest('hex')
  const key = '/models/female.' + hash + '.bin'
  const base = 'https://assets.example'
  const calls: string[] = []
  const request = t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(url)
    return new Response(url === base + key ? new Uint8Array([5]) : bytes)
  })
  assert.deepEqual(await loadPack('female', hash, base), bytes)
  assert.deepEqual(calls, [base + key, '.' + key])
  request.mock.mockImplementation(async () => new Response(bytes))
  assert.deepEqual(await loadPack('female', hash, base), bytes)
  assert.equal(request.mock.callCount(), 3)
  await assert.rejects(loadPack('male', 'invalid', base), /integrity/)
})
