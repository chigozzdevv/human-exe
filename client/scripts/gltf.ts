export { AnimationMixer, LoopOnce } from 'three'
export { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
export { Mesh } from 'three'
export type { AnimationClip, Group } from 'three'

export interface GeometryFile {
  nodes: { matrix?: number[], translation?: number[], scale?: number[], rotation?: number[], skin?: number }[]
  meshes: {
    name: string
    primitives: {
      attributes: { POSITION: number }
      indices: number
      mode?: number
      targets?: { POSITION: number }[]
    }[]
  }[]
  accessors: { bufferView: number, byteOffset?: number, count: number, componentType: number, sparse?: unknown }[]
  bufferViews: { byteOffset?: number, byteStride?: number }[]
}
