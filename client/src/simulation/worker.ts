import type { engine } from './engine.ts'
import { solveOral, type SolverInput } from './solver.ts'

type Task = { input: SolverInput, kernel: WebAssembly.Module }

self.onmessage = ({ data: { input, kernel } }: MessageEvent<Task>) => {
  const instance = new WebAssembly.Instance(kernel)
  const data = solveOral(instance.exports as typeof engine, input)
  self.postMessage({ input, data }, { transfer: [data.buffer] })
}
