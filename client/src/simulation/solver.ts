import type { engine } from './engine.ts'

export type SolverInput = readonly number[]

export function solveOral(instance: typeof engine, input: SolverInput) {
  const pointer = instance.oral(...input)
  if (!pointer) throw RangeError('Invalid intake settings')
  return new Float64Array(instance.memory.buffer, pointer, instance.oral_length()).slice()
}
