import { solve, type SolverInput } from './kinetics.ts'

self.onmessage=({data:input}:MessageEvent<SolverInput>)=>{
  const data=solve(input)
  self.postMessage({input,data},{transfer:[data.buffer]})
}
