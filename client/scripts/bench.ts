import { readFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { OrthographicCamera } from 'three'
import { directed } from '#events'
import { interpret } from '#assistant'
import { session } from '#player'
import { unpack } from '../src/viewer/geometry.ts'
import { orient } from '../src/viewer/camera.ts'
import assets from '../assets/geometry.json' with { type: 'json' }

const coffee = directed('coffee')

const { plan } = interpret('coffee', 'male')
if (!plan) throw Error('Benchmark requires the coffee plan')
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
const html = readFileSync('index.html', 'utf8')
console.log('HTML:', Buffer.byteLength(html), 'bytes')
for (const [id, { bytes, layers }] of Object.entries(assets)) {
  const data = html.split('id="mesh-' + id + '">')[1].split('</script>')[0]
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
