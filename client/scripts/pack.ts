import type { GeometryFile } from './gltf.ts'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { basename } from 'node:path'
import { gzipSync } from 'node:zlib'
import { BufferAttribute, BufferGeometry } from 'three'
import manifest from '../../studio/exports/manifest.json' with { type: 'json' }

type ManifestRow = typeof manifest[number]
interface MeshData {
  name: string
  vertices: Float32Array
  delta: Float32Array | null
  indices: Uint32Array
}

function verified(path: string, digest: string) {
  const bytes = readFileSync('../' + path)
  if (createHash('sha256').update(bytes).digest('hex') !== digest) throw Error('Source changed: ' + path)
  return bytes
}

const groups: Record<string, string[]> = {
  heart: ['septum', 'papillary', 'valves', 'atrium_L', 'atrium_R', 'ventricle_L', 'ventricle_R'],
  portal: ['portal_in', 'hepatic_out'],
  circulation: ['vessels', 'aorta', 'carotid'],
  lungs: ['bronchi', 'lung_L', 'lung_R', 'trachea'],
  kidneys: ['kidney_L', 'kidney_R'],
  gut: ['duodenum', 'jejunum', 'ileum'],
}

function readLayers(row: ManifestRow) {
  verified(row.metadata, row.metadataSha256)
  const file = verified(row.file, row.geometrySha256)
  const end = 20 + file.readUInt32LE(12)
  const gltf: GeometryFile = JSON.parse(file.toString('utf8', 20, end))
  if (gltf.nodes.some(n => n.matrix || n.rotation || n.translation || n.scale || n.skin != null))
    throw Error('Expected registered geometry with baked transforms')

  function array<T extends Float32Array | Uint32Array>(
    id: number, Type: new (buffer: ArrayBufferLike, offset: number, count: number) => T, size: number,
  ): T {
    const a = gltf.accessors[id]
    const view = gltf.bufferViews[a.bufferView]
    if (view.byteStride || a.sparse || a.componentType !== (size === 3 ? 5126 : 5125))
      throw Error('Unsupported source layout')
    const offset = file.byteOffset + end + 8 + (view.byteOffset ?? 0) + (a.byteOffset ?? 0)
    return new Type(file.buffer, offset, size * a.count)
  }

  const layers = new Map<string, MeshData[]>()
  for (const name of row.meshes) {
    const mesh = gltf.meshes.find(m => m.name === name)
    if (!mesh) throw Error('Missing mesh ' + name)
    const [part] = mesh.primitives
    if (mesh.primitives.length !== 1 || (part.mode ?? 4) !== 4) throw Error(name)
    const key = Object.keys(groups).find(k => groups[k].includes(name)) ?? name
    if (!layers.has(key)) layers.set(key, [])
    layers.get(key)!.push({
      name,
      vertices: array(part.attributes.POSITION, Float32Array, 3),
      delta: part.targets && name !== 'atrium_L' ? array(part.targets[0].POSITION, Float32Array, 3) : null,
      indices: array(part.indices, Uint32Array, 1),
    })
  }
  return layers
}

function pack(row: ManifestRow) {
  const chunks: Buffer[] = []
  const layers = []
  let bytes = 0
  function append(data: Int8Array | Int16Array | Uint16Array | Uint32Array) {
    const offset = bytes
    const pad = (4 - data.byteLength % 4) % 4
    chunks.push(Buffer.from(data.buffer, data.byteOffset, data.byteLength), Buffer.alloc(pad))
    bytes += data.byteLength + pad
    return offset
  }

  for (const [name, parts] of readLayers(row)) {
    const count = parts.reduce((n, p) => n + p.vertices.length / 3, 0)
    const size = parts.reduce((n, p) => n + p.indices.length, 0)
    const Index = count <= 65535 ? Uint16Array : Uint32Array
    const positions = new Float32Array(3 * count)
    const indices = new Index(size)
    const delta = parts.some(p => p.delta) ? new Int16Array(positions.length) : null
    let v = 0, i = 0, max = 0
    for (const part of parts) {
      positions.set(part.vertices, v * 3)
      for (const x of part.vertices) max = Math.max(max, Math.abs(x))
      for (const j of part.indices) {
        if (j >= part.vertices.length / 3) throw Error('Invalid index in ' + name)
        indices[i++] = v + j
      }
      v += part.vertices.length / 3
    }
    const scale = max / 32767
    const packed = new Int16Array(positions.length)
    for (let j = 0; j < packed.length; j++) packed[j] = Math.round(positions[j] / scale)
    if (delta) {
      let offset = 0
      for (const part of parts) {
        if (part.delta) {
          if (part.delta.length !== part.vertices.length) throw Error('Invalid target in ' + name)
          for (let j = 0; j < part.delta.length; j++) {
            const value = Math.round(part.delta[j] / scale)
            if (!Number.isFinite(value) || Math.abs(value) > 32767) throw Error('Invalid offset in ' + name)
            delta[offset + j] = value
          }
        }
        offset += part.vertices.length
      }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(positions, 3))
    geometry.setIndex(new BufferAttribute(indices, 1))
    geometry.computeVertexNormals()
    const normals = geometry.attributes.normal.array
    const unit = new Int8Array(normals.length)
    for (let j = 0; j < unit.length; j++) unit[j] = Math.round(127 * normals[j])
    layers.push({
      name, members: parts.map(p => p.name), count, size, scale,
      delta: delta ? append(delta) : null, position: append(packed), normal: append(unit), index: append(indices),
    })
  }
  const id = basename(row.file, '.glb')
  const data = gzipSync(Buffer.concat(chunks), { level: 6 })
  writeFileSync('assets/' + id + '.bin.gz', data)
  return [id, { bytes, transfer: data.length, sha256: createHash('sha256').update(data).digest('hex'), layers }] as const
}

export function packAssets() {
  mkdirSync('assets', { recursive: true })
  const assets = Object.fromEntries(manifest.map(pack))
  writeFileSync('assets/geometry.json', JSON.stringify(assets))
  return assets
}
