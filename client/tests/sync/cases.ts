import type { SyncOptions } from '../../src/sync/client.ts'
import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { execFileSync, spawn } from 'node:child_process'
import { resolve as resolvePath } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { randomUUID, randomBytes } from 'node:crypto'
import { bindSync, createSync } from '../../src/sync/index.ts'
import { planFor, execute } from '#assistant'
import { directed, library, resolve } from '#events'
import { session, type Player, type Plan } from '#player'

const coffee = directed('coffee')

const origin = 'https://human.example'

function checkpoint(film: number) {
  const plan = planFor({ event: 'coffee' }, 'female')
  assert.ok(plan)
  const player = session(coffee, plan)
  player.seek(film)
  return player.snapshot()
}

function client(t: TestContext, key: string = randomUUID(), options: SyncOptions = {}) {
  const sync = createSync({ key, ...options })
  t.after(sync.disconnect)
  return sync
}

async function service(t: TestContext) {
  const binary = resolvePath(process.env.CARGO_TARGET_DIR || '../target', 'debug/human-server')
  const env = { ...process.env, HUMAN_APP_ORIGIN: origin, MONGODB_DATABASE: 'human_test_' + randomUUID().replaceAll('-', '') }
  let url = ''
  let server: ReturnType<typeof spawn>
  async function start() {
    const child = spawn(binary, ['serve'], {
      env: { ...env, PORT: url ? new URL(url).port : '0' }, stdio: ['ignore', 'pipe', 'inherit'],
    })
    server = child
    const [chunk] = await Promise.race([
      once(child.stdout, 'data'),
      once(child, 'exit').then(() => { throw Error('Axum failed to start') }),
    ])
    url = String(chunk).trim().replace('Listening on ', '')
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/)
  }
  async function stop() {
    if (!server || server.exitCode !== null || server.signalCode) return
    server.kill('SIGTERM')
    await once(server, 'exit')
  }
  t.after(stop)
  await start()
  const db = {
    issue: () => execFileSync(binary, ['issue'], { env, encoding: 'utf8' }).trim(),
    revoke: (account: string) => execFileSync(binary, ['revoke', account], { env }),
    async lookup(code: string) {
      const response = await fetch(url + '/api/session', { headers: { Authorization: 'Bearer ' + code } })
      assert.equal(response.status, 200)
      return await response.json() as { account: string, revision: number }
    },
  }
  return { start, stop, code: db.issue(), url, db }
}

test('local checkpoints survive reopen, isolate object edits and reject private or invalid inputs', t => {
  const key = randomUUID()
  const a = client(t, key)
  const frame = checkpoint(19.25)
  a.save(frame)
  frame.position.film = 0
  const b = client(t, key)
  const loaded = b.load()
  assert.deepEqual(loaded, checkpoint(19.25))
  loaded.position.film = 1
  assert.equal(b.load()?.position.film, 19.25)
  for (const extra of [{ token: 'x' }, { bookmark: { prompt: 'x' } }, { rate: NaN },
    { samples: [] }, { series: Array(33).fill(1) }, { event: null, plan: null }])
    assert.throws(() => Reflect.apply(b.save, b, [{ ...frame, ...extra }]))
  assert.equal(b.load()?.position.film, 19.25)
  b.clear()
  assert.equal(localStorage.getItem(key), null)
})

test('invalid storage can recover and a stale tab cannot replace a later save', t => {
  const key = randomUUID()
  localStorage.setItem(key, '{')
  const a = client(t, key)
  assert.equal(a.status().storage, 'invalid')
  assert.equal(a.load(), null)
  a.save(checkpoint(2))
  assert.equal(a.status().storage, null)
  const b = client(t, key)
  a.save(checkpoint(6))
  b.save(checkpoint(10))
  assert.equal(b.status().storage, 'changed')
  assert.deepEqual(client(t, key).load(), checkpoint(6))
})

test('origin, authentication, conditional writes, size limit, revocation and account isolation', async t => {
  const { db, url, code } = await service(t)
  const api = url + '/api/session'
  const headers: Record<string, string> = { Authorization: 'Bearer ' + code }
  const request = async (options?: RequestInit) => (await fetch(api, options)).status
  assert.equal(await request(), 401)
  assert.equal(await request({ headers: { ...headers, Origin: 'null' } }), 403)
  const preflight = await fetch(api, { method: 'OPTIONS', headers: { Origin: origin } })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin)
  const result = await fetch(api, { headers })
  assert.equal(result.status, 200)
  const put = (body: string) => request({ method: 'PUT', headers, body })
  assert.equal(await put('null'), 428)
  headers['If-Match'] = result.headers.get('etag')!
  headers['Content-Type'] = 'application/json'
  assert.equal(await put('['), 400)
  assert.equal(await put(JSON.stringify({ ...checkpoint(1), question: 'x' })), 400)
  assert.equal(await put(' '.repeat(16385)), 413)
  const writes = await Promise.all([put(JSON.stringify(checkpoint(4))), put(JSON.stringify(checkpoint(5)))])
  assert.deepEqual(writes.sort(), [200, 412])
  const key = randomUUID()
  const a = client(t, key)
  assert.throws(() => a.connect('http://human.example', code))
  assert.equal((await a.connect(url, randomBytes(32).toString('base64url'))).error, 401)
  await a.connect(url, code)
  assert.equal(localStorage.getItem(key)?.includes(code), false)
  a.disconnect()
  a.save(checkpoint(8))
  const other = db.issue()
  assert.equal((await a.connect(url, other)).error, 'different-account')
  assert.equal((await db.lookup(other)).revision, 0)
  assert.equal(a.status().pending, true)
  db.revoke((await db.lookup(code)).account)
  assert.equal((await a.connect(url, code)).error, 401)
  assert.equal(a.status().connected, false)
  a.forget()
  assert.equal(a.load(), null)
  assert.equal((await a.connect(url, other)).revision, 0)
})

test('two devices converge after offline edits, reopen, explicit conflict choices and deletion', async t => {
  const { url, code } = await service(t)
  const key = randomUUID()
  const a = client(t)
  const b = client(t, key)
  a.save(checkpoint(19.25))
  assert.equal((await a.connect(url, code)).revision, 1)
  await b.connect(url, code)
  assert.deepEqual(b.load(), a.load())
  b.disconnect()
  b.save(checkpoint(24))
  a.save(checkpoint(20))
  await a.flush()
  const reopened = client(t, key)
  assert.equal(reopened.status().pending, true)
  assert.equal((await reopened.connect(url, code)).conflict, true)
  assert.equal(reopened.load()?.position.film, 24)
  assert.equal(reopened.remote()?.snapshot?.position.film, 20)
  assert.equal((await reopened.resolve('local')).revision, 3)
  await a.flush()
  assert.equal(a.load()?.position.film, 24)
  a.save(checkpoint(8))
  reopened.save(checkpoint(9))
  await a.flush()
  assert.equal((await reopened.flush()).conflict, true)
  await reopened.resolve('remote')
  assert.equal(reopened.load()?.position.film, 8)
  reopened.disconnect()
  reopened.clear()
  const cleared = client(t, key)
  await cleared.connect(url, code)
  assert.equal(cleared.status().pending, false)
  await a.flush()
  assert.equal(a.load(), null)
  assert.equal(a.status().revision, 5)
})

test('a disconnected service retries automatically and keeps committed data across restart', async t => {
  const server = await service(t)
  const { url, code } = server
  const a = client(t)
  a.save(checkpoint(10))
  await a.connect(url, code)
  const first = await server.db.lookup(code)
  assert.equal(first.revision, 1)
  await server.stop()
  a.save(checkpoint(12))
  assert.equal((await a.flush()).error, 'network')
  assert.equal(a.status().pending, true)
  await server.start()
  for (let i = 0; i < 60 && a.status().pending; i++) await sleep(100)
  assert.equal(a.status().pending, false)
  assert.equal(a.status().error, null)
  const restored = await server.db.lookup(code)
  assert.equal(restored.account, first.account)
  assert.equal(restored.revision, first.revision + 1)
  const b = client(t)
  await b.connect(url, code)
  assert.deepEqual(b.load(), checkpoint(12))
})

test('a newer edit survives an in-flight write and duplicate saves do not advance the revision', async t => {
  const { url, code } = await service(t)
  const a = client(t)
  await a.connect(url, code)
  a.save(checkpoint(4))
  const first = a.flush()
  a.save(checkpoint(6))
  assert.equal((await first).revision, 2)
  a.save(checkpoint(6))
  assert.equal((await a.flush()).revision, 2)
  const b = client(t)
  await b.connect(url, code)
  assert.equal(b.load()?.position.film, 6)
})

test('an unpaired local session never silently replaces an existing remote session', async t => {
  const { url, code } = await service(t)
  const a = client(t)
  const b = client(t)
  a.save(checkpoint(3))
  b.save(checkpoint(7))
  await a.connect(url, code)
  assert.equal((await b.connect(url, code)).conflict, true)
  a.save(checkpoint(8))
  await a.flush()
  assert.equal((await b.resolve('local')).conflict, true)
  assert.equal(b.remote()?.snapshot?.position.film, 8)
  await b.resolve('remote')
  assert.equal(b.load()?.position.film, 8)
})

test('restoring an event waits for its data and cannot replace a newer selection', async t => {
  const saved = checkpoint(16.5)
  for (const cancel of [false, true]) {
    const key = randomUUID()
    client(t, key).save(saved)
    const loading = Promise.withResolvers<void>()
    const restored: typeof saved[] = []
    const api = bindSync({
      key, read: () => null,
      prepare: () => loading.promise,
      restore: s => restored.push(s),
    })
    t.after(api.destroy)
    assert.deepEqual(restored, [])
    if (cancel) api.cancelRestore()
    loading.resolve()
    await sleep(0)
    assert.deepEqual(restored, cancel ? [] : [saved])
    assert.equal(api.status().player, null)
  }
})

test('a failed remote download keeps the local checkpoint intact and can be retried', async t => {
  const { url, code } = await service(t)
  const a = client(t)
  const first = checkpoint(3)
  const second = checkpoint(15)
  a.save(first)
  await a.connect(url, code)
  let fail = false
  const received: (typeof first | null)[] = []
  const b = client(t, randomUUID(), {
    prepare: async () => { if (fail) throw Error('Interrupted') },
    onPull: s => received.push(s),
  })
  await b.connect(url, code)
  a.save(second)
  await a.flush()
  fail = true
  assert.equal((await b.flush()).error, 'player-rejected')
  assert.deepEqual(b.load(), first)
  assert.deepEqual(received, [first])
  fail = false
  assert.equal((await b.flush()).error, null)
  assert.deepEqual(b.load(), second)
  assert.deepEqual(received, [first, second])
})

test('the player binding restores a paused hold, protects unflushed edits and handles a remote clear', async t => {
  const key = randomUUID()
  const { url, code } = await service(t)
  const plan = planFor({ event: 'coffee' }, 'female')
  assert.ok(plan)
  let player: Player | null = session(coffee, plan)
  const reset = () => { player = null }
  const bind = () => bindSync({
    key,
    read: () => player?.snapshot() ?? null,
    restore(saved) { player = session(coffee, saved.plan, saved) },
    reset,
  })
  const first = bind()
  player.seek(19.25)
  const before = player.current()
  first.checkpoint(false)
  await sleep(180)
  assert.equal(first.load()?.position.film, 19.25)
  first.destroy()
  reset()
  const a = bind()
  assert.ok(player)
  t.after(a.destroy)
  assert.equal(player.clock.playing, false)
  assert.equal(player.current().shot.id, before.shot.id)
  assert.equal(player.current().minutes, before.minutes)
  assert.deepEqual(player.current().values, before.values)
  await a.connect(url, code)
  const b = client(t)
  await b.connect(url, code)
  b.save(checkpoint(10))
  await b.flush()
  player.seek(18)
  assert.equal((await a.flush()).conflict, true)
  assert.equal(a.load()?.position.film, 18)
  await a.resolve('remote')
  assert.equal(player.clock.film, 10)
  b.clear()
  await b.flush()
  await a.flush()
  assert.equal(player, null)
  assert.equal(a.load(), null)
})

test('the recorded runs restore the same sample and readings from saved inputs', t => {
  const key = randomUUID()
  const store = client(t, key)
  let count = 0
  for (const [id, entry] of library) {
    if (resolve(id).journey) continue
    for (const [selection, track] of entry.tracks.entries()) {
      const event = resolve(id, selection)
      const plan: Plan = {
        event: id, body: 'female', route: entry.route, seconds: 30, selection, horizon: track.time.at(-1)!,
      }
      const player = session(event, plan)
      player.seek(19.25)
      const frame = player.current()
      store.save(player.snapshot())
      const saved = createSync({ key }).load()
      assert.ok(saved)
      const restored = session(resolve(saved.plan.event, saved.plan.selection), saved.plan, saved)
      assert.deepEqual(restored.snapshot(), player.snapshot())
      const current = restored.current()
      assert.equal(current.row, frame.row)
      assert.equal(current.sampled, frame.sampled)
      assert.deepEqual(current.values, frame.values)
      count++
    }
  }
  assert.ok(count > 0)
  t.diagnostic(count + ' runs')
})

test('a second player restores an ongoing chapter paused, then returns to the original camera and signal', async t => {
  const { url, code } = await service(t)
  const a = client(t)
  const b = client(t)
  const player = session(coffee, planFor({ event: 'coffee' }, 'female'))
  player.seek(19.25)
  player.clock.speed(2)
  player.signal('plasma')
  player.orbit(0.12, -0.34, 2)
  player.chart(true)
  const original = player.snapshot()
  player.compare(8)
  player.reference('male')
  player.replay('brain', 0.5, 0)
  player.clock.tick(1450)
  a.save(player.snapshot())
  await a.connect(url, code)
  await b.connect(url, code)
  const saved = b.load()
  assert.ok(saved)
  const restored = session(resolve(saved.plan.event, saved.plan.selection), saved.plan, saved)
  assert.equal(restored.clock.playing, false)
  assert.deepEqual(restored.snapshot(), player.snapshot())
  assert.deepEqual(restored.current().other, player.current().other)
  restored.restore()
  assert.deepEqual(restored.snapshot(), original)
  assert.equal(restored.clock.playing, false)
})

test('the free cofactor keeps its enzyme and bookmark across synchronized players', async t => {
  const { url, code } = await service(t)
  const a = client(t)
  const b = client(t)
  const player = session(resolve('ethanol'), planFor({ event: 'ethanol' }, 'male'))
  player.seek(8.75)
  player.orbit(0.32, -0.18, 1.3)
  const before = player.snapshot()
  execute(player, { op: 'inspect', target: 'protein2' }, 0)
  execute(player, { op: 'bound' }, 0)
  execute(player, { op: 'free' }, 0)
  assert.equal(player.current().solute?.name, 'nad')
  a.save(player.snapshot())
  await a.connect(url, code)
  await b.connect(url, code)
  const saved = b.load()
  assert.ok(saved)
  const other = session(resolve(saved.plan.event, saved.plan.selection), saved.plan, saved)
  assert.deepEqual(other.snapshot(), player.snapshot())
  assert.match(execute(other, { op: 'bound' }, 0), /PDB 1O00/)
  other.reference('female')
  assert.equal(other.current().solute?.model.deposit?.source, '1O00')
  execute(other, { op: 'restore' }, 0)
  assert.deepEqual(other.snapshot(), before)
})
