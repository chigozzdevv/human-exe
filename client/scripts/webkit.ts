import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { build, preview } from 'vite'
import { library } from '#events'

const preparations = Object.fromEntries([...library].map(([id, entry]) => [id, entry.tracks.length]))
const probe = await build({
  configFile: false, logLevel: 'warn', define: { preparations: JSON.stringify(preparations) },
  build: { write: false, lib: { entry: 'scripts/browser.ts', formats: ['iife'], name: 'browserCheck' } },
})
const output = Array.isArray(probe) ? probe[0] : probe
if (!('output' in output) || output.output[0].type !== 'chunk') throw Error('Missing browser check')

const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } })
try {
  const url = server.resolvedUrls?.local[0]
  if (!url) throw Error('Cannot open the local preview')
  const check = spawn('swift', ['scripts/browser.swift', url, ...process.argv.slice(2)], {
    stdio: ['pipe', 'inherit', 'inherit'],
  })
  check.stdin.end(output.output[0].code)
  const [code] = await once(check, 'close')
  process.exitCode = code ?? 1
} finally {
  await server.close()
}
