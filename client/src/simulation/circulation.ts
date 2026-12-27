import type { Body } from '#player'
import network from '../../../data/parameters/circulation.json' with { type: 'json' }
import pelvic from '../../../data/parameters/iliac.json' with {type:'json'}
import viscera from '../../../data/parameters/viscera.json' with {type:'json'}
import { extend } from './branches.ts'
import { engine } from './engine.ts'

export const bloodVolume = Object.values(network.volumeMl).reduce((a, b) => a + b, 0)
const networkEdges=extend(extend(network.edges,pelvic.changes),viscera.changes)
const vessels = (body: Body) => networkEdges.map((edge, index) => {
  const ml = engine.blood_volume(index, Number(body === 'male'))
  if (!Number.isFinite(ml) || ml <= 0) throw Error('Missing vascular pool for ' + edge.name)
  return { ...edge, ml, index, transit: 60 * ml / edge.flow }
})

export const models = { female: vessels('female'), male: vessels('male') }
export const circuit = models.female

// Weighting complete loops preserves edge flows through merges and splits.
type Edge = typeof circuit[number]
export function circuits(circuit: Edge[] = models.female) {
  const loops: { edges: Edge[], flow: number, seconds: number }[] = []
  function walk(edge: Edge, flow: number, path: Edge[], elapsed: number) {
    if (path.includes(edge)) throw Error('Unexpected shunt at ' + edge.name)
    const edges = [...path, edge], seconds = elapsed + edge.transit
    if (edge.to === 'lv') {
      loops.push({ edges, flow, seconds })
      return
    }
    const next = circuit.filter(e => e.from === edge.to)
    const out = next.reduce((sum, e) => sum + e.flow, 0)
    for (const branch of next) walk(branch, flow * branch.flow / out, edges, seconds)
  }
  for (const e of circuit) if (e.from === 'lv') walk(e,e.flow,[],0)
  return loops
}

export const circulation = { female: circuits(models.female), male: circuits(models.male) }
export const loops = circulation.female
export function locate(loop: typeof loops[number], time: number) {
  let t = time % loop.seconds
  for (const edge of loop.edges) {
    if (t < edge.transit) return { index: edge.index, fraction: t / edge.transit }
    t -= edge.transit
  }
  return { index: loop.edges[0].index, fraction: 0 }
}

export function exposure(edge: number, minutes: number, halfLife: number, body: Body = 'female', absorption = 4) {
  const share = engine.tracer(edge, minutes, halfLife, absorption, Number(body === 'male'))
  return share * bloodVolume / models[body][edge].ml
}
