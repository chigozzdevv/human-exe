import { readFileSync } from 'node:fs'
import { referenceAtlas } from '../alignment/pack.ts'
import { Mesh, MeshBasicMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import network from '../../../data/parameters/circulation.json' with { type: 'json' }
import { assemble, unpack } from '../../src/viewer/geometry.ts'
import { separateCranial } from '../../src/viewer/atlas/registration.ts'
import { catalog } from '../../src/viewer/atlas/catalog.ts'

export const edges = network.edges.map((e, index) => ({ ...e, index }))
export type Edge = typeof edges[number]

export async function load(id: string, packed=false, split=packed) {
  const parts = new Map<string, Mesh>()
  if (id.includes('-') || id==='brain') {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const bytes=packed&&id!=='brain'?referenceAtlas(id):Uint8Array.from(readFileSync('../studio/assets/atlas/'+id+'.glb')).buffer
    const { scene } = await loader.parseAsync(bytes, '')
    scene.updateMatrixWorld(true)
    if(split&&id!=='brain')separateCranial(scene)
    scene.traverse(m => {
      if (m instanceof Mesh) parts.set(m.name === 'skin_1' ? 'skin' : m.name, m)
    })
  } else {
    const data = readFileSync('assets/' + id + '.bin.gz').toString('base64')
    const model = assemble(await unpack(id, data), () => new MeshBasicMaterial())
    for (const mesh of model.children) parts.set(mesh.name, mesh)
  }
  return parts
}

export const vascular = (key: string) => key === 'circulation' || key === 'portal' || catalog.get(key)?.system === 'vessels'
export function positions(mesh: Mesh) {
  const attr = mesh.geometry.attributes.position
  return Array.from({ length: attr.count }, (_, i) => new Vector3().fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld).multiplyScalar(1000))
}
