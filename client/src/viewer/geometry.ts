import { config, loadPack } from '../config.ts'
import { archive } from '#data'
import type { Material } from 'three'
import { BufferGeometry, BufferAttribute, Group, Mesh } from 'three'
import manifest from '../../assets/geometry.json' with { type: 'json' }

interface Layer {
  name: string
  members: string[]
  count: number
  size: number
  scale: number
  position: number
  normal: number
  index: number
  delta: number | null
}
export const geometryPacks: Record<string, { bytes: number, sha256: string, layers: Layer[] }> = manifest
export interface MeshGroup<T extends Material> extends Group {
  children: Mesh<BufferGeometry, T>[]
}

export function decode(text: string): Uint8Array<ArrayBuffer> {
  const bytesType: typeof Uint8Array & { fromBase64?: (s: string) => Uint8Array<ArrayBuffer> } = Uint8Array
  if (bytesType.fromBase64) return bytesType.fromBase64(text)
  const raw = atob(text)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

export async function loadGeometry(id: string, signal?: AbortSignal) {
  const [packed] = await Promise.all([
    loadPack(id, geometryPacks[id].sha256, (await config).assets, signal),
    id === 'female' || id === 'male' ? archive.load?.('vessels-' + id, signal) : undefined,
  ])
  return unpack(id, packed)
}

export function inflate(packed: Uint8Array<ArrayBuffer>) {
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).arrayBuffer()
}

export async function unpack(id: string, packed: Uint8Array<ArrayBuffer>) {
  const buffer = await inflate(packed)
  const { bytes, layers } = geometryPacks[id]
  if (buffer.byteLength !== bytes) throw Error('Incomplete geometry for ' + id)
  return layers.map(layer => {
    const { name, position, normal, index, scale, count, size } = layer
    const Index = count <= 65535 ? Uint16Array : Uint32Array
    const geometry = new BufferGeometry()
    geometry.name = name
    geometry.setAttribute('position', new BufferAttribute(new Int16Array(buffer, position, count * 3), 3))
    geometry.setAttribute('normal', new BufferAttribute(new Int8Array(buffer, normal, count * 3), 3, true))
    if (layer.delta != null)
      geometry.setAttribute('delta', new BufferAttribute(new Int16Array(buffer, layer.delta, count * 3), 3))
    geometry.setIndex(new BufferAttribute(new Index(buffer, index, size), 1))
    geometry.computeBoundingSphere()
    return { geometry, scale }
  })
}

export function assemble<T extends Material>(
  parts: Awaited<ReturnType<typeof unpack>>,
  material: (name: string, deform: boolean) => T,
) {
  const group = new Group() as MeshGroup<T>
  for (const { geometry, scale } of parts) {
    const mesh = new Mesh(geometry, material(geometry.name, geometry.hasAttribute('delta')))
    mesh.name = geometry.name
    mesh.scale.setScalar(scale)
    mesh.renderOrder = mesh.name === 'body' ? 2 : mesh.material.transparent ? 1 : 0
    group.add(mesh)
  }
  group.updateMatrixWorld()
  return group
}
