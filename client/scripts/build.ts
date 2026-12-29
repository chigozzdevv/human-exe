import './prepare.ts'
import { release } from './release.ts'
import { writeFileSync } from 'node:fs'
import { build } from 'vite'

await build()
const { intentCatalog } = await import('./intents.ts')
const { library } = await import('#events')
writeFileSync('dist/intents.json', JSON.stringify(intentCatalog()))
release([...library.keys()])
