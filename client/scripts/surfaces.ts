import { muscleLayers } from '../src/viewer/atlas/catalog.ts'
import { encodeMesh } from './glb.ts'

type Block = { buffer: number, byteOffset?: number, byteLength: number }
type View = Block & { extensions?: { EXT_meshopt_compression?: Block } }
interface Atlas {
  nodes: { name: string, mesh?: number, extras?: unknown }[]
  meshes: { primitives: { attributes: Record<string, number>, indices: number }[] }[]
  accessors: { bufferView: number }[]
  bufferViews: View[]
  buffers: Block[]
}

export function splitSurfaces(source: Buffer) {
  const end = 20 + source.readUInt32LE(12)
  const atlas: Atlas = JSON.parse(source.toString('utf8', 20, end))
  const layers = atlas.nodes.filter(node => node.mesh != null && muscleLayers.has(node.name))
  if (new Set(layers.map(node => node.name)).size !== muscleLayers.size) throw Error('Incomplete muscle layers')

  function select(muscular: boolean) {
    const blocks: Buffer[] = []
    const meshes: Atlas['meshes'] = [], accessors: Atlas['accessors'] = [], bufferViews: View[] = []
    const mapped = new Map<number, number>()
    const offsets = atlas.buffers.map(() => 0)
    function copy(block: Block) {
      const { buffer, byteLength, byteOffset = 0 } = block
      const aligned = Math.ceil(byteLength / 4) * 4
      const start = offsets[buffer]
      offsets[buffer] += aligned
      if (buffer === 0) {
        const offset = end + 8 + byteOffset
        if (offset + byteLength > source.length) throw Error('Truncated atlas geometry')
        blocks.push(source.subarray(offset, offset + byteLength))
        if (aligned > byteLength) blocks.push(Buffer.alloc(aligned - byteLength))
      }
      return { ...block, byteOffset: start }
    }
    function accessor(index: number) {
      const a = atlas.accessors[index]
      const prior = mapped.get(a.bufferView)
      if (prior !== undefined) return accessors.push({ ...a, bufferView: prior }) - 1
      const view = atlas.bufferViews[a.bufferView]
      const compressed = view.extensions?.EXT_meshopt_compression
      if ((view.buffer !== 0) !== !!compressed) throw Error('Invalid atlas buffer')
      const next: View = copy(view)
      if (compressed) next.extensions = { EXT_meshopt_compression: copy(compressed) }
      mapped.set(a.bufferView, bufferViews.length)
      return accessors.push({ ...a, bufferView: bufferViews.push(next) - 1 }) - 1
    }
    // Preserve every parent transform, including the groups used only in the detailed atlas.
    const nodes = atlas.nodes.map(node => {
      if (node.mesh == null) return node
      if (muscleLayers.has(node.name) !== muscular) return { ...node, mesh: undefined, extras: undefined }
      const mesh = atlas.meshes[node.mesh]
      const primitives = mesh.primitives.map(p => ({
        ...p,
        attributes: Object.fromEntries(Object.entries(p.attributes).map(([key, index]) => [key, accessor(index)])),
        indices: accessor(p.indices),
      }))
      return { ...node, mesh: meshes.push({ ...mesh, primitives }) - 1 }
    })
    const buffers = atlas.buffers.map((b, i) => ({ ...b, byteLength: offsets[i] }))
    return encodeMesh({ ...atlas, nodes, meshes, accessors, bufferViews, buffers }, blocks)
  }
  return { core: select(false), muscles: select(true) }
}
