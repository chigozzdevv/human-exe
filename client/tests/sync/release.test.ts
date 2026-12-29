import { test } from 'node:test'
import { once } from 'node:events'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { release } from '../../scripts/release.ts'
import { library } from '#events'

test('a release keeps its previous assets and rolls back without serving damaged files', async t => {
  const server = resolve(process.env.CARGO_TARGET_DIR || '../target', 'debug/human-server')
  const dir = mkdtempSync(join(tmpdir(), 'human-release-'))
  const project = join(dir, 'client')
  const dist = join(project, 'dist')
  const root = join(dir, 'staging')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const env = { ...process.env, PORT: '0', HUMAN_HOST: '127.0.0.1', MONGODB_URI: '', BOUNDLESS_API_KEY: '',
    BOUNDLESS_MODEL: '', R2_PUBLIC_URL: '', HUMAN_DIST: dist }
  const run = (...args: string[]) => execFileSync(server, args, { env, encoding: 'utf8', stdio: 'pipe' }).trim()

  const events = [...library.keys()]
  const path = join(project, 'assets')
  mkdirSync(path, { recursive: true })
  writeFileSync(join(path, 'engine.json'), readFileSync('assets/engine.json'))
  const stage = (version: string) => {
    rmSync(dist, { recursive: true, force: true })
    mkdirSync(join(dist, 'assets'), { recursive: true })
    mkdirSync(join(dist, 'models'))
    writeFileSync(join(dist, 'index.html'), version)
    writeFileSync(join(dist, 'assets', 'style.css'), 'body{}')
    writeFileSync(join(dist, 'assets', version + '.js'), 'export default "' + version + '"')
    for (const name of ['overview-female','overview-male','anatomy-female','anatomy-male']) {
      const bytes = name + version
      const key = createHash('sha256').update(bytes).digest('hex')
      writeFileSync(join(dist, 'models', name + '.' + key + '.bin'), bytes)
    }
    release(events, project)
    const id = run('stage', root)
    assert.match(id, /^[a-f0-9]{64}$/)
    assert.equal(run('activate', root, id), id)
    return id
  }

  mkdirSync(join(dir, 'data'), { recursive: true })
  const first = stage('first')
  assert.throws(() => run('rollback', root))
  const second = stage('second')
  assert.equal(run('stage', root), second)
  const child = spawn(server, ['serve'], { env: { ...env, HUMAN_DIST: root }, stdio: ['ignore', 'pipe', 'inherit'] })
  t.after(async () => {
    if (child.exitCode === null && !child.signalCode) {
      child.kill('SIGTERM')
      await once(child, 'exit')
    }
  })
  const [line] = await Promise.race([once(child.stdout, 'data'), once(child, 'exit').then(() => { throw Error('Server exited') })])
  const address = String(line).trim().replace('Listening on ', '')
  const response = await fetch(address + '/')
  assert.equal(response.headers.get('content-encoding'), 'gzip')
  assert.match(response.headers.get('cache-control') ?? '', /no-cache/)
  assert.equal(await response.text(), 'second')
  const script = await fetch(address + '/assets/second.js', { headers: { 'Accept-Encoding': 'gzip, br' } })
  assert.equal(script.headers.get('content-encoding'), 'br')
  assert.equal(await script.text(), 'export default "second"')
  const legacy = await fetch(address + '/assets/second.js', { headers: { 'Accept-Encoding': 'gzip' } })
  assert.equal(legacy.headers.get('content-encoding'), 'gzip')
  assert.equal(await legacy.text(), 'export default "second"')
  const old = await fetch(address + '/assets/first.js', { headers: { 'Accept-Encoding': 'br' } })
  assert.equal(old.headers.get('content-encoding'), 'br')
  assert.match(old.headers.get('cache-control') ?? '', /immutable/)
  assert.equal(await old.text(), 'export default "first"')
  assert.equal(run('rollback', root), first)
  const bad = join(root, second, 'assets/second.js.gz')
  writeFileSync(bad, 'corrupt')
  assert.throws(() => run('activate', root, second), /Invalid bytes/)
  assert.throws(() => run('activate', root, '../dist'), /Invalid client release ID/)
  assert.equal(JSON.parse(readFileSync(join(root, 'current.json'), 'utf8')).active, first)
})
