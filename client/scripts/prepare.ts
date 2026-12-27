import './engine.ts'
import { packAssets } from './pack.ts'
import { copyFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs'

const geometry = packAssets()
const { packAtlas } = await import('./atlas.ts')
const packs = { ...geometry, ...await packAtlas(), ...await packAtlas('interiors') }
const folder = 'public/models'
mkdirSync(folder, { recursive: true })
for (const file of readdirSync(folder)) {
  if (/^[a-z0-9-]+\.[a-f\d]{64}\.bin$/.test(file)) unlinkSync(folder + '/' + file)
}
for (const [id, pack] of Object.entries(packs))
  copyFileSync('assets/' + id + '.bin.gz', folder + '/' + id + '.' + pack.sha256 + '.bin')
