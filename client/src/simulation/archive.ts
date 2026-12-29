import type { Compound, Protein, Scene } from './molecular/library.ts'
import type { BindingSite } from './sites.ts'
import type { Cable } from './nerves.ts'
import type { Change } from './branches.ts'

type Inventories = typeof import('../../../data/parameters/amounts.json')
type Vessels = typeof import('../../../data/parameters/vessels/female.json')

export interface Tables {
  recordings: Record<string, unknown>
  transports: Record<string, unknown>
  sites: Record<string, BindingSite>
  proteins: Record<string, Protein>
  compounds: Record<string, Compound>
  scenes: Record<string, Scene>
  structures: Partial<{
    pump: typeof import('../../../data/parameters/pump.json')
    nkcc2: typeof import('../../../data/parameters/nkcc2.json')
    channel: typeof import('../../../data/parameters/channel.json')
    lipoprotein: typeof import('../../../data/parameters/lipoprotein.json')
  }>
  amounts: Record<string, Inventories[keyof Inventories]>
  delivery: Record<string, number[]>
  disposition: Record<string, number[][]>
  turnover: Record<string, { model: string, rows: Record<string, number[][]> }>
  vessels: Record<string, Vessels>
  anatomy: Record<string, {
    nerves: Cable[]
    plexus: typeof import('../../../data/parameters/plexus.json')['female']
    urinary: typeof import('../../../data/parameters/urinary.json')['female']
  }>
  routes: Record<string, {
    pelvic: typeof import('../../../data/parameters/iliac.json')['set']['female']
    viscera: typeof import('../../../data/parameters/viscera.json')['set']['female']
    prior: number
    volumes: number[]
  }>
}

export interface ArchiveIndex {
  resting: { pulse: number, breaths: number }
  changes: Change[]
  groups: Record<string, string[]>
}

export type Archive = Tables & {
  resting: ArchiveIndex['resting']
  load?: (key: string, signal?: AbortSignal) => Promise<void>
}

type Read = (sha256: string, signal?: AbortSignal) => Promise<Partial<Tables>>

export function openArchive(index: ArchiveIndex, read: Read) {
  const tables: Tables = {
    recordings: {}, transports: {}, sites: {}, proteins: {}, amounts: {}, delivery: {},
    disposition: {}, turnover: {}, vessels: {}, anatomy: {}, routes: {}, compounds: {}, scenes: {}, structures: {},
  }
  const loaded = new Set<string>()
  async function load(key: string, signal?: AbortSignal) {
    signal?.throwIfAborted()
    if (!Object.hasOwn(index.groups, key)) throw RangeError('Unknown dataset ' + key)
    const missing = index.groups[key].filter(id => !loaded.has(id))
    const parts = await Promise.all(missing.map(hash => read(hash, signal)))
    signal?.throwIfAborted()
    // Publish only complete sets so a cancelled request cannot leave a partial simulation.
    for (const [i, part] of parts.entries()) {
      if (loaded.has(missing[i])) continue
      for (const key of Object.keys(part) as (keyof Tables)[]) Object.assign(tables[key], part[key])
      loaded.add(missing[i])
    }
  }
  return { ...tables, resting: index.resting, load }
}
