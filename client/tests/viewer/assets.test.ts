import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { connection, loadDataset, loadPack } from '../../src/config.ts'

test('event data uses the app origin, shares transfers and rejects a corrupt response before retry', async t => {
  const text = JSON.stringify({ recordings: { sample: [1.25, 3.75] } })
  const hash = createHash('sha256').update(text).digest('hex')
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(url)
    return new Response(calls.length === 1 ? '{}' : text)
  })
  await assert.rejects(loadDataset(hash), /integrity/)
  const pair = await Promise.all([loadDataset(hash), loadDataset(hash)])
  assert.deepEqual(pair, [JSON.parse(text), JSON.parse(text)])
  await assert.rejects(loadDataset(hash, AbortSignal.abort()), { name: 'AbortError' })
  assert.deepEqual(calls, Array(2).fill('./assets/data-' + hash + '.json'))
})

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

test('a slow transfer can outlast the idle timeout without repeating the download', async t => {
  const bytes = new Uint8Array([1,2,3])
  const hash = createHash('sha256').update(bytes).digest('hex')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let stream!: ReadableStreamDefaultController<Uint8Array>
  const request = t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    return new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        stream = controller
        init.signal!.addEventListener('abort', () => controller.error(init.signal!.reason))
      },
    }))
  })
  const pack = loadPack('atlas', hash, 'https://assets.example')
  for (const byte of bytes) {
    t.mock.timers.tick(6000)
    stream.enqueue(Uint8Array.of(byte))
    await new Promise<void>(resolve => setImmediate(resolve))
  }
  stream.close()
  assert.deepEqual(await pack, bytes)
  assert.equal(request.mock.callCount(), 1)
})

test('a stalled external model retries once locally and clears its timer', async t => {
  const bytes = new Uint8Array([2, 3, 1])
  const hash = createHash('sha256').update(bytes).digest('hex')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const calls: AbortSignal[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const signal = init.signal!
    calls.push(signal)
    if (url.startsWith('.')) return new Response(bytes)
    return new Promise<Response>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  })
  const pack = loadPack('atlas', hash, 'https://assets.example')
  t.mock.timers.tick(8001)
  assert.deepEqual(await pack, bytes)
  t.mock.timers.tick(20000)
  assert.deepEqual(calls.map(signal => signal.aborted), [true, false])
})

test('concurrent model requests share a transfer and queued downloads start with a fresh timeout', async t => {
  const bytes = new Uint8Array([8, 2])
  const hash = createHash('sha256').update(bytes).digest('hex')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const streams: ReadableStreamDefaultController<Uint8Array>[] = []
  const request = t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) =>
    new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        streams.push(controller)
        init.signal!.addEventListener('abort', () => controller.error(init.signal!.reason))
      },
    })))
  const packs = Array.from({length: 7}, (_, i) => loadPack('model-' + i, hash, null))
  assert.equal(loadPack('model-5', hash, null), packs[5])
  assert.equal(request.mock.callCount(), 4)
  for (const batch of [packs.slice(0,4), packs.slice(4)]) {
    t.mock.timers.tick(6300)
    for (const stream of streams.splice(0)) {
      stream.enqueue(bytes)
      stream.close()
    }
    for (const result of await Promise.all(batch)) assert.deepEqual(result, bytes)
  }
  assert.equal(request.mock.callCount(), 7)
})

test('changing reference cancels its active and queued packs without retrying or dropping shared anatomy', async t => {
  const bytes = new Uint8Array([5,2,1])
  const hash = createHash('sha256').update(bytes).digest('hex')
  const owner = new AbortController()
  const host = 'https://assets.example'
  const streams = new Map<string, ReadableStreamDefaultController<Uint8Array>>()
  const calls: string[] = []
  t.mock.method(globalThis,'fetch',async (url:string, init:RequestInit)=>{
    const name=url.split('/').at(-1)!.split('.')[0]
    calls.push(name)
    return new Response(new ReadableStream<Uint8Array>({
      start(stream){
        streams.set(name,stream)
        init.signal!.addEventListener('abort',()=>stream.error(init.signal!.reason))
      },
    }))
  })
  const shared=loadPack('brain',hash,host)
  const original=Array.from({length:6},(_,i)=>loadPack('source-'+i,hash,host,owner.signal))
  assert.equal(original[1],loadPack('source-1',hash,host,owner.signal))
  const selected=loadPack('next',hash,host,new AbortController().signal)
  const rejected=original.map(p=>assert.rejects(p,{name:'AbortError'}))
  assert.equal(calls.length,4)
  owner.abort()
  await Promise.all(rejected)
  await assert.rejects(loadPack('stale',hash,host,owner.signal),{name:'AbortError'})
  assert.deepEqual(calls,['brain','source-0','source-1','source-2','next'])
  for(const name of ['brain','next']){
    streams.get(name)!.enqueue(bytes)
    streams.get(name)!.close()
  }
  assert.deepEqual(await Promise.all([shared,selected]),[bytes,bytes])
})

test('parallel anatomy transfers contribute to the same bandwidth estimate', async t => {
  const bytes = new Uint8Array(300_000)
  const hash = createHash('sha256').update(bytes).digest('hex')
  let now = 0
  const original = connection().bytesPerSecond
  t.mock.method(performance, 'now', () => now)
  const downloads = [Promise.withResolvers<Response>(), Promise.withResolvers<Response>()]
  let next = 0
  t.mock.method(globalThis, 'fetch', () => downloads[next++].promise)
  const first = loadPack('first', hash, null)
  const second = loadPack('second', hash, null)
  now = 450
  downloads[0].resolve(new Response(bytes))
  await first
  assert.equal(connection().bytesPerSecond, original)
  now = 600
  downloads[1].resolve(new Response(bytes))
  await second
  assert.equal(connection().bytesPerSecond, 1_000_000)
})
