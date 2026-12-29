import './engine.ts'
import { packAssets } from './pack.ts'
import { copyFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs'

const geometry = packAssets()
const { packAtlas } = await import('./atlas.ts')
const { packDatasets } = await import('./datasets.ts')
const folder = 'public/models'
mkdirSync(folder, { recursive: true })
const packs = { ...geometry, ...await packAtlas('atlas',folder), ...await packAtlas('interiors',folder) }
packDatasets()
for (const [id, pack] of Object.entries(geometry))
  copyFileSync('assets/' + id + '.bin.gz', folder + '/' + id + '.' + pack.sha256 + '.bin')
const current=new Set(Object.entries(packs).map(([id,pack])=>id+'.'+pack.sha256+'.bin'))
for (const file of readdirSync(folder)) {
  if (!current.has(file)&&/^[a-z0-9-]+\.[a-f\d]{64}\.bin$/.test(file)) unlinkSync(folder + '/' + file)
}
