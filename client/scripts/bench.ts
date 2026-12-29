import { readdirSync, readFileSync, statSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { OrthographicCamera } from 'three'
import { directed } from '#events'
import { planFor } from '#assistant'
import { session } from '#player'
import { unpack } from '../src/viewer/geometry.ts'
import { orient } from '../src/viewer/camera.ts'
import assets from '../assets/geometry.json' with { type: 'json' }
import atlas from '../assets/atlas.json' with { type: 'json' }
import interiors from '../assets/interiors.json' with { type: 'json' }
import datasets from '../assets/datasets.json' with { type: 'json' }

const coffee = directed('coffee')

const plan = planFor({ event: 'coffee' }, 'male')
const player = session(coffee, plan)
const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 30)
player.compare(8)
function sample(count: number) {
  let sum = 0
  const start = performance.now()
  for (let i = 0; i < count; i++) {
    player.seek((i * 37 % 1801) / 60)
    const frame = player.current()
    orient(camera, coffee.lens(frame), frame.pose, 1.5)
    if (!frame.other || frame.values.systemic == null) throw Error('Missing benchmark values')
    sum += frame.values.systemic + frame.other.systemic + camera.projectionMatrix.elements[0]
  }
  if (!Number.isFinite(sum)) throw Error('Invalid measurement')
  return (performance.now() - start) * 1000 / count
}

sample(20000)
const times = Array.from({ length: 9 }, () => sample(100000)).sort((a, b) => a - b)
console.log(process.version, process.platform, process.arch, '· CPU only, no DOM or GPU')
console.log('100,000 reverse/random seeks + two runs + camera, median of 9:', times[4].toFixed(3), 'µs/frame')
console.log('HTML:', statSync('dist/index.html').size, 'bytes')
const scripts = readdirSync('dist/assets').filter(file => file.endsWith('.js'))
const total = (files: string[], suffix = '') => files.reduce((sum, file) => sum + statSync('dist/assets/' + file + suffix).size, 0)
const html = readFileSync('dist/index.html', 'utf8')
const entry = scripts.filter(file => html.includes('"/assets/' + file + '"'))
function report(label: string, files: string[]) {
  console.log(label, files.length, 'files,', total(files), 'bytes, gzip', total(files, '.gz'), 'Brotli', total(files, '.br'))
}
report('Entry JavaScript', entry)
report('All JavaScript including workers', scripts)
console.log('Largest JavaScript chunk', Math.max(...scripts.map(file => total([file]))), 'bytes')
for (const body of ['female', 'male'] as const) {
  const first = atlas[`overview-${body}`].transfer + interiors.tract.transfer
  console.log(body, 'opening geometry', first, 'bytes, additional detail', atlas[`anatomy-${body}`].transfer,
    'bytes, optional muscle layers', atlas[`layers-overview-${body}`].transfer, 'and', atlas[`layers-anatomy-${body}`].transfer, 'bytes')
}
const events = Object.entries(datasets.groups).filter(([id]) => id.startsWith('event-'))
const bytes = events.map(([, hashes]) => total(hashes.map(hash => 'data-' + hash + '.json'), '.gz')).sort((a, b) => a - b)
console.log('Cold event data, gzip bytes:', 'median', bytes[Math.floor(bytes.length / 2)], 'largest', bytes.at(-1))
for (const [id, { bytes, layers, sha256 }] of Object.entries(assets)) {
  const data = readFileSync('dist/models/' + id + '.' + sha256 + '.bin')
  const elapsed = []
  for (let i = 0; i < 6; i++) {
    const start = performance.now()
    const decoded = await unpack(id, data)
    if (i > 0) elapsed.push(performance.now() - start)
    for (const part of decoded) part.geometry.dispose()
  }
  const ms = elapsed.sort((a, b) => a - b)[2]
  const triangles = layers.reduce((sum, layer) => sum + layer.size / 3, 0)
  console.log(id, triangles, 'triangles,', bytes, 'decoded bytes, median of 5:', ms.toFixed(2), 'ms')
}
