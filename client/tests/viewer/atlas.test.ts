import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { packCortex } from '../../scripts/pial/pack.ts'
import { aligned } from '../../scripts/alignment/pack.ts'
import { prepare } from '../../src/viewer/atlas/assets.ts'
import { layer } from '../../src/viewer/atlas/layers.ts'
import { structures } from '../../src/viewer/atlas/catalog.ts'
import { baseline, motion } from '../../src/viewer/atlas/tissue.ts'
import { destination } from '../../src/viewer/atlas/request.ts'
import { goBack, inspect, level, overview, selectSystem, setView, view, visit } from '../../src/viewer/atlas/state.ts'
import source from '../../../studio/assets/atlas/manifest.json' with { type: 'json' }

const html = readFileSync('index.html', 'utf8')
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

test('the six embedded atlas packs decode to the credited sources and published objects', async () => {
  assert.equal(Object.keys(source).length, 6)
  assert.equal(html.match(/id="atlas-/g)?.length, 6)
  const triangles = new Map<string, number>()
  for (const [id, hash] of Object.entries(source)) {
    const start = 'id="atlas-' + id + '">'
    const position = html.indexOf(start)
    assert.ok(position > 0)
    const bytes = Buffer.from(html.slice(position + start.length, html.indexOf('</script>', position)), 'base64')
    const raw = gunzipSync(bytes)
    const input = readFileSync('../studio/assets/atlas/' + id + '.glb')
    assert.equal(sha(input), hash)
    const registered = id==='brain' ? await packCortex(input) : /^(overview|anatomy)-/.test(id) ? aligned(input,id,hash) : input
    assert.equal(sha(raw), sha(registered))
    assert.ok(readFileSync('dist/models/' + id + '.' + sha(bytes) + '.bin').equals(bytes))
    const model = await prepare(Uint8Array.from(raw).buffer, id)
    const keys = structures(id.endsWith('female') ? 'female' : 'male', model.scale)
    assert.deepEqual(new Set(model.parts.keys()), new Set(keys.map(k => k.key)))
    const n = id === 'brain' ? 12 : id === 'cortical' ? 2 : id.endsWith('female') ? 135 : 136
    assert.equal(model.parts.size, n)
    let total = 0
    for (const [key, m] of model.parts) {
      assert.ok(m.geometry.getAttribute('normal').count)
      assert.ok(!model.bounds.get(key)!.isEmpty())
      total += m.geometry.index!.count / 3
    }
    triangles.set(id, total)
    if (model.scale === 'body') {
      assert.ok(model.box.max.y > 1.5 && model.box.max.y < 1.9)
      selectSystem('vessels')
      assert.equal(layer('heart', model, view()), 'inner')
      assert.equal(layer('aorta', model, view()), 'inner')
      assert.equal(layer('skin', model, view()), 'shell')
      assert.equal(layer('liver', model, view()), null)
      inspect('heart')
      assert.equal(layer('aorta', model, view()), null)
      setView({ surface: 'slice' })
      assert.equal(layer('heart', model, view()), 'inner')
    }
    model.dispose()
  }
  for (const body of ['female', 'male']) assert.ok(triangles.get('anatomy-' + body)! > triangles.get('overview-' + body)!)
  assert.equal(triangles.get('brain'), 652562)
})

test('scale changes drop old selections and restore the body system', () => {
  selectSystem('organs')
  inspect('heart')
  assert.equal(view().surface, 'slice')
  setView({ depth: 28 })
  inspect(null)
  assert.equal(view().surface, 'glass')
  assert.equal(view().depth, 50)
  inspect('brain')
  assert.equal(view().scale, 'brain')
  inspect('thalamus')
  assert.equal(view().focus, 'thalamus')
  level('cortical')
  assert.equal(view().focus, null)
  assert.equal(view().scale, 'cortical')
  level('body')
  assert.equal(view().system, 'organs')
  assert.equal(view().scale, 'body')
})

test('the prompt takes exact anatomy requests and leaves timed events to the player', () => {
  assert.equal(destination('Follow coffee for eight hours in thirty seconds. Slow down at the brain.', 'female'), undefined)
  assert.equal(destination('Exercise in 60 seconds', 'male'), undefined)
  assert.equal(destination('What happens if I drink coffee?', 'male'), undefined)
  assert.equal(destination('Heart rate after running', 'female'), undefined)
  assert.equal(destination('Uterus', 'male'), undefined)
  assert.deepEqual(destination('Left kidney', 'female'), { scale: 'body', key: 'kidney_l' })
  for (const body of ['female', 'male'] as const) {
    for (const part of structures(body, 'body')) assert.ok(destination(part.label, body), part.label)
    selectSystem('all')
    visit(destination('Show me the heart', body)!)
    assert.equal(view().focus, 'heart')
    assert.equal(view().surface, 'slice')
    goBack()
    assert.ok(overview(view()))
    visit(destination('Zoom in on the brain', body)!)
    assert.equal(view().scale, 'brain')
    goBack()
    assert.ok(overview(view()))
    visit(destination('Show me the blood vessels', body)!)
    assert.equal(view().system, 'vessels')
    goBack()
    assert.ok(overview(view()))
    visit(destination('Full body', body)!)
    assert.ok(!overview(view()))
    goBack()
    assert.ok(overview(view()))
  }
})

test('heart and lungs follow the separate resting rates of the Pulse reference', () => {
  assert.deepEqual(baseline, { pulse: 72.05, breaths: 11.9 })
  assert.equal(motion(0).beat, 0)
  assert.ok(motion(24 / baseline.pulse).beat > .9999)
  assert.ok(motion(60 / baseline.pulse).beat < .0001)
  assert.ok(motion(30 / baseline.breaths).breath > .9999)
  assert.ok(motion(60 / baseline.breaths).breath < .0001)
})
