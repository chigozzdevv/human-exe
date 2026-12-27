import { engine } from '#simulation'
import type { RecordedRun, Samples } from '#simulation'
import type { Anatomy, Scene } from '../player/experience.ts'

function oscillator(run: RecordedRun, rate?: Samples) {
  if (!rate) return
  const { time } = run
  const cycles = new Float64Array(time.length)
  for (let i = 1; i < time.length; i++) {
    const previous = rate[i - 1], current = rate[i]
    if (previous != null && current != null)
      cycles[i] = cycles[i - 1] + (time[i] - time[i - 1]) * (previous + current) / 120
  }
  return (i: number, t: number) => {
    const a = rate[i], b = rate[i + 1]
    if (a == null) return 0
    const dt = t - time[i]
    return engine.cycle(cycles[i], dt, a, b ?? a, b == null ? 0 : time[i + 1] - time[i])
  }
}

export function movement(run: RecordedRun, organs: ('heart' | 'lungs')[] = ['heart', 'lungs']) {
  if (run.clock !== 'seconds') return
  const values = (name: string, unit: string) => organs.includes(name === 'Heart rate' ? 'heart' : 'lungs')
    ? run.fields.find(f => f.name === name && f.unit === unit)?.values : undefined
  const raw = values('Lung volume', 'mL') ?? values('Volume change', 'mL')
  const volume = raw?.filter((v): v is number => v != null && Number.isFinite(v))
  const heart = oscillator(run, values('Heart rate', 'beats/min'))
  const lungs = oscillator(run, values('Breathing rate', 'breaths/min'))
  if (!volume?.length && !heart && !lungs) return
  const low = volume?.length ? Math.min(...volume) : 0
  const span = volume && Math.max(...volume) - low
  return ({ row, source }: { row: number, source: number }) => ({
    heart: heart?.(row, source) ?? 0,
    lungs: raw ? (span && raw[row] != null ? (raw[row] - low) / span : 0) :
      0.35 * (lungs?.(row, source) ?? 0),
  })
}

function thorax(run: RecordedRun, organs: ('heart' | 'lungs')[]): Anatomy {
  const motion = movement(run, organs)
  if (!motion) throw RangeError('No compatible motion signal in ' + run.track.title)
  return {
    motion,
    subject: ({ body }) => ({ asset: body, units: 1, unit: 'm', scale: 'Thorax', source: 'HuBMAP' }),
    lens: ({ body }) => body === 'female' ?
      [0, 0.51, 0, 0.41, -0.19, 0.08] : [0, 0.5, 0, 0.44, -0.19, 0.08],
    highlight: (_, part) => part === 'heart' && organs.includes('heart') && run.fields.some(f => f.name === 'Heart rate'),
    explanation: 'Illustrative motion from sampled lung volume or integrated absolute rates. Compression can skip cycles. No chamber volume is inferred.',
  }
}

function molecule(asset: string, source: string): Anatomy {
  return {
    subject: () => ({ asset, units: 1, unit: 'nm', scale: 'Molecule', source }),
    lens: () => [0, 0, 0, 2.2, -0.23, 0.12],
    highlight: () => false,
    explanation: 'Separate static structure. The timeline gives no binding or occupancy data.',
  }
}

function digestion(organ: string): Anatomy {
  return {
    subject: () => ({ asset: 'digestion', units: 1, unit: 'm', scale: 'Organ', source: 'BodyParts3D' }),
    lens: () => [0, 0.09, 0, 0.54, -0.19, 0.05],
    highlight: (_, part) => part === organ,
    explanation: 'Separate static digestive atlas. Shape is independent of stomach contents.',
  }
}

export function anatomy(run: RecordedRun, scene?: Scene): Anatomy {
  if (!scene) return {}
  switch (scene.type) {
    case 'thorax': return thorax(run, scene.organs)
    case 'molecule': return molecule(scene.asset, scene.source)
    case 'digestion': return digestion(scene.organ)
    default: throw RangeError('Unknown anatomy view')
  }
}
