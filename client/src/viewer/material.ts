import type { MeshGroup } from './geometry.ts'
import { ShaderMaterial, AdditiveBlending, NormalBlending, DoubleSide, FrontSide, Vector3 } from 'three'
import vertexShader from './shaders/anatomy.vert.glsl?raw'
import fragmentShader from './shaders/anatomy.frag.glsl?raw'

const palette: Record<string, number[]> = {
  body: [1, 0.43, 0.70, 0.79, 0.88],
  lungs: [2, 0.28, 0.94, 0.54, 0.49],
  heart: [0, 1, 0.87, 0.21, 0.19],
  liver: [0, 1, 0.68, 0.29, 0.21],
  brain: [0, 1, 0.96, 0.70, 0.62],
  kidneys: [0, 1, 0.81, 0.32, 0.31],
  pancreas: [0, 0.96, 0.97, 0.64, 0.28],
  gallbladder: [0, 0.94, 0.60, 0.73, 0.35],
  gut: [0, 0.93, 0.95, 0.61, 0.45],
  colon: [2, 0.39, 0.85, 0.46, 0.37],
  spine: [2, 0.30, 0.95, 0.84, 0.70],
  circulation: [2, 0.43, 1, 0.34, 0.25],
  portal: [2, 0.56, 0.28, 0.58, 0.90],
  protein_trace: [3, 0.55, 0.36, 0.76, 0.83],
  protein_context: [3, 0.15, 0.39, 0.8, 0.85],
  ligand_N: [0, 1.06, 0.26, 0.56, 1],
  ligand_O: [0, 1.06, 1, 0.23, 0.15],
  ligand_C: [0, 1.06, 1, 0.68, 0.25],
  ligand_bonds: [0, 1, 1, 0.72, 0.43],
  cortical_segment_751294744: [4, 1.25, 0.99, 0.64, 0.36],
}

export function material(name: string, deform: boolean) {
  const [mode, strength, r, g, b] = palette[name] ?? [0, 0.9, 0.90, 0.58, 0.48]
  const transparent = mode > 0 && mode < 4
  return new ShaderMaterial({
    defines: deform ? { DEFORM: 1 } : {},
    vertexShader, fragmentShader, transparent,
    userData: { strength },
    uniforms: {
      weight: { value: 0 }, kind: { value: mode }, gain: { value: strength }, hot: { value: 0 },
      crop: { value: 0 }, pigment: { value: new Vector3(r, g, b) },
    },
    side: transparent ? FrontSide : DoubleSide,
    depthWrite: !transparent,
    depthTest: mode !== 1,
    premultipliedAlpha: transparent,
    blending: transparent ? AdditiveBlending : NormalBlending,
  })
}

export function accent(group: MeshGroup<ShaderMaterial>, view: string, highlight: (view: string, name: string) => boolean) {
  const focused = ['gut', 'liver', 'blood', 'brain'].includes(view)
  for (const mesh of group.children) {
    const hot = highlight(view, mesh.name)
    const { uniforms, userData } = mesh.material
    uniforms.crop.value = view === 'surface' ? 1 : 0
    uniforms.hot.value = hot ? 1 : 0
    uniforms.gain.value = hot ? (view === 'blood' ? 0.7 : 1.06) : userData.strength * (focused ? 0.48 : 1)
    mesh.visible = !focused || hot || mesh.material.transparent
  }
}
