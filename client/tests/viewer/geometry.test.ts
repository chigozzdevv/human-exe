import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename } from 'node:path'
import { Frustum, Matrix4, MeshBasicMaterial, OrthographicCamera, Raycaster, Vector2 } from 'three'
import { assemble, unpack, geometryPacks as assets, type MeshGroup } from '../../src/viewer/geometry.ts'
import { orient, scaleBar } from '../../src/viewer/camera.ts'
import type { GeometryFile } from '../../scripts/gltf.ts'
import sources from '../../../studio/exports/manifest.json' with { type: 'json' }
import { session } from '#player'
import { directed } from '#events'
import { planFor } from '#assistant'

const coffee = directed('coffee')

const bytes = (id: string) => readFileSync('dist/models/' + id + '.' + assets[id].sha256 + '.bin')
const models = new Map<string, MeshGroup<MeshBasicMaterial>>()

test('the web entry loads local scripts, styles and fonts and includes the license notices', () => {
  const html = readFileSync('dist/index.html', 'utf8')
  assert.doesNotMatch(html, /application\/octet-stream|(?:src|href)="(?:https?:)?\/\//i)
  assert.match(html, /three.js authors/)
  assert.match(html, /SIL OPEN FONT LICENSE/i)
  const links = Array.from(html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g), m => m[1])
  assert.ok(links.some(path => path.endsWith('.js')))
  assert.ok(links.some(path => path.endsWith('.css')))
  for (const path of links) assert.ok(statSync('dist' + path).size > 0, path)
  const css = links.filter(path => path.endsWith('.css')).map(path => readFileSync('dist' + path, 'utf8')).join('\n')
  assert.doesNotMatch(css, /url\(\s*['"]?(?:https?:)?\/\//i)
  const fonts = readdirSync('dist/assets').filter(path => path.endsWith('.woff2'))
  assert.equal(fonts.length, 2)
  for (const font of fonts) assert.ok(css.includes(font))
  assert.deepEqual(Object.keys(assets).sort(), sources.map(s => basename(s.file, '.glb')).sort())
})

for (const source of sources) {
  const id = basename(source.file, '.glb')
  test(id + ' loads from the release and agrees with archived GLB vertices and faces', async () => {
    const file = readFileSync('../' + source.file)
    assert.equal(createHash('sha256').update(file).digest('hex'), source.geometrySha256)
    const end = file.readUInt32LE(12) + 20
    const gltf: GeometryFile = JSON.parse(file.toString('utf8', 20, end))
    const packed = bytes(id)
    assert.equal(packed.length, assets[id].transfer)
    assert.equal(createHash('sha256').update(packed).digest('hex'), assets[id].sha256)
    const layers = await unpack(id, packed)
    const group = assemble(layers, () => new MeshBasicMaterial())
    models.set(id, group)
    const names = new Set<string>()
    for (const layer of assets[id].layers) {
      const mesh = group.children.find(m => m.name === layer.name)
      assert.ok(mesh)
      const { geometry, scale } = mesh
      const positions = geometry.getAttribute('position').array
      assert.ok(positions instanceof Int16Array)
      const indices = geometry.getIndex()!.array
      assert.equal(indices.BYTES_PER_ELEMENT, layer.count > 65535 ? 4 : 2)
      let vertex = 0, face = 0, maxError = 0
      for (const name of layer.members) {
        names.add(name)
        const primitive = gltf.meshes.find(mesh => mesh.name === name)!.primitives[0]
        const a = gltf.accessors[primitive.attributes.POSITION]
        const b = gltf.accessors[primitive.indices]
        const point = end + 8 + (gltf.bufferViews[a.bufferView].byteOffset ?? 0)
        const delta = geometry.getAttribute('delta')?.array
        const target = primitive.targets && name !== 'atrium_L' && gltf.accessors[primitive.targets[0].POSITION]
        const base = target ? end + 8 + (gltf.bufferViews[target.bufferView].byteOffset ?? 0) : 0
        if (target) assert.ok(delta)
        const index = end + 8 + (gltf.bufferViews[b.bufferView].byteOffset ?? 0)
        for (let i = 0; i < a.count * 3; i++) {
          const expected = file.readFloatLE(point + i * 4)
          const error = Math.abs(positions[vertex * 3 + i] * scale.x - expected)
          maxError = Math.max(maxError, error)
          if (delta) {
            const offset = target ? file.readFloatLE(base + i * 4) : 0
            maxError = Math.max(maxError, Math.abs(delta[vertex * 3 + i] * scale.x - offset))
          }
        }
        for (let i = 0; i < b.count; i++) {
          if (indices[face++] !== file.readUInt32LE(index + i * 4) + vertex) assert.fail(name)
        }
        vertex += a.count
      }
      assert.ok(maxError <= scale.x * 0.500001)
      assert.equal(face, indices.length)
      assert.equal(vertex * 3, positions.length)
    }
    assert.deepEqual(names, new Set(source.meshes))
  })
}

test('both references and all four scales are in frame at landscape and portrait sizes', () => {
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 30)
  const scales = new Set()
  for (const body of coffee.references) {
    const player = session(coffee, planFor({ event: 'coffee' }, body))
    assert.equal(models.get(body)!.children.length, 13)
    for (const view of Object.keys(coffee.views)) {
      player.inspect(view)
      const frame = player.current()
      const subject = coffee.subject(frame)
      const group = models.get(subject.asset)
      assert.ok(group)
      scales.add(subject.scale)
      for (const aspect of [16 / 9, 9 / 16]) {
        const span = orient(camera, coffee.lens(frame), frame.pose, aspect)
        const bar = scaleBar(span, 760, subject.units, subject.unit)
        assert.ok(bar.width >= 36 && bar.width <= 93)
        const clip = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        const frustum = new Frustum().setFromProjectionMatrix(clip)
        assert.ok(group.children.some(o => frustum.intersectsObject(o)), view)
        if (['body', 'gut', 'brain', 'liver'].includes(view)) {
          const ray = new Raycaster()
          ray.setFromCamera(new Vector2(0, 0), camera)
          assert.ok(ray.intersectObject(group.getObjectByName(view)!).length, body + ' ' + view)
        }
      }
    }
  }
  assert.deepEqual(scales, new Set(['Body', 'Organ', 'Cell', 'Molecule']))
})

test('broken payloads fail explicitly', async () => {
  await assert.rejects(() => unpack('male', bytes('female')))
  await assert.rejects(() => unpack('male', new Uint8Array()))
})
