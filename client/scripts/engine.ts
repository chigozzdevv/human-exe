import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const target = 'wasm32-unknown-unknown'
const dir = resolve(process.env.CARGO_TARGET_DIR || '../target')
execFileSync('cargo', ['build', '--locked', '-p', 'human-engine', '--release', '--target', target, '--target-dir', dir], {
  cwd: '..', stdio: 'inherit',
})
const binary = readFileSync(resolve(dir, target, 'release/human_engine.wasm'))
mkdirSync('assets', { recursive: true })
writeFileSync('assets/engine.json', JSON.stringify({ wasm: binary.toString('base64') }))
console.log('Rust engine ·', binary.length, 'bytes')
