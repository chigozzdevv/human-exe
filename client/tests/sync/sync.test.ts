import { test } from 'node:test'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { createServer } from 'node:net'

test('isolated Web Storage, Axum and MongoDB', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'human-storage-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { NODE_TEST_CONTEXT, BOUNDLESS_API_KEY, BOUNDLESS_MODEL, R2_PUBLIC_URL, ...env } = process.env
  const probe = createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const address = probe.address()
  if (!address || typeof address === 'string') throw Error('Missing test socket')
  const port = String(address.port)
  probe.close()
  await once(probe, 'close')
  const mongo = spawn(env.MONGOD_BIN || 'mongod', ['--dbpath', dir, '--bind_ip', '127.0.0.1', '--port', port, '--logpath', join(dir, 'test.log')])
  try {
    await once(mongo, 'spawn')
    const output = execFileSync(process.execPath, [
      '--experimental-strip-types', '--experimental-webstorage', '--localstorage-file=' + join(dir, 'local.db'),
      '--test', fileURLToPath(new URL('cases.ts', import.meta.url)),
    ], {
      env: { ...env, HUMAN_HOST: '127.0.0.1', MONGODB_URI: 'mongodb://127.0.0.1:' + port + '/?serverSelectionTimeoutMS=6000' },
      encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'inherit', 'inherit'],
    })
    if (output) t.diagnostic(output)
  } finally {
    if (mongo.pid && mongo.exitCode === null) {
      mongo.kill('SIGTERM')
      await once(mongo, 'exit')
    }
  }
})
