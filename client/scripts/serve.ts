import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

const path = new URL('../../.env', import.meta.url)
const file = existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {}
const env = { ...process.env }
for (const key of [
  'BOUNDLESS_API_KEY', 'BOUNDLESS_MODEL', 'BOUNDLESS_FALLBACK_MODEL', 'DEEPGRAM_API_KEY',
  'HUMAN_AI_REQUESTS_PER_HOUR', 'HUMAN_SPEECH_CHARS_PER_HOUR',
]) {
  if (file[key] !== undefined) env[key] ??= file[key]
}

const server = spawn('cargo', ['run', '--locked', '-p', 'human-server', '--', 'serve'], { env, stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.kill(signal))
server.once('exit', code => { process.exitCode = code ?? 1 })
