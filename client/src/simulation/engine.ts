import binary from '../../assets/engine.json' with { type: 'json' }

interface Engine {
  memory: WebAssembly.Memory
  oral(...settings:number[]):number
  oral_length():number
  digestion(bites:number,interval:number,transit:number):number
  digestion_length():number
  cardiac(bpm: number, phase: number, signal: number): number
  lung_input(count:number):number
  lung_compute():number
  lung_length():number
  dead_space_ml():number
  respiratory(phase: number, signal: number): number
  archived_volume(edge: number, revision: number): number
  blood_volume(edge: number, body?: number): number
  regional_response(body:number,entry:number):number
  regional_length():number
  regional_step():number
  tracer(edge: number, minutes: number, half: number, absorption: number, body?: number): number
  peak(ka: number, ke: number): number
  systemic(ka: number, ke: number, hours: number): number
  remaining(ka: number, hours: number): number
  oral_signal(signal: number, minutes: number, half: number, ka: number, dose: number, litres: number): number
  cycle(phase: number, dt: number, first: number, last: number, span: number): number
  source_time(from: number, to: number, progress: number): number
}

const bytes = Uint8Array.from(atob(binary.wasm), ch => ch.charCodeAt(0))
export const kernel = new WebAssembly.Module(bytes)
const instance = new WebAssembly.Instance(kernel)
export const engine = instance.exports as WebAssembly.Exports & Engine

export function firstOrder(ka: number, ke: number) {
  if (![ka, ke].every(k => Number.isFinite(k) && k > 0)) throw RangeError('Invalid rate')
  return { peak: engine.peak(ka, ke), systemic: (hours: number) => engine.systemic(ka, ke, hours) }
}
