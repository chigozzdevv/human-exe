import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { archive, changes, definitions } from './data.ts'
import { bindingKeys } from '../src/player/catalog.ts'
import type { EventFile } from '../src/player/experience.ts'
import type { ArchiveIndex, Tables } from '../src/simulation/archive.ts'
import { compound, protein, scene } from '../src/simulation/molecular/library.ts'

type Pack = Partial<Record<keyof Tables, Record<string, unknown>>>

function mergeSmall(packs: Map<string, Pack>) {
  const shared = [...packs.entries()].filter(([group]) => group.includes('/'))
    .map(([group, pack]) => ({ group, pack, owners: group.split('/'), bytes: Buffer.byteLength(JSON.stringify(pack)) }))
    .sort((a, b) => a.owners.length - b.owners.length)
  for (const item of shared) {
    if (item.bytes >= 4096) continue
    // A tiny shared table can travel with the narrowest larger pack its users already need.
    const host = shared.find(p => p.bytes >= 4096 && item.owners.every(id => p.owners.includes(id)))
    if (!host) continue
    for (const key of Object.keys(item.pack) as (keyof Tables)[])
      Object.assign(host.pack[key] ??= {}, item.pack[key])
    packs.delete(item.group)
  }
}

export function packDatasets() {
  const index: ArchiveIndex = { resting: archive.resting, changes, groups: {} }
  const resources = new Map<string, { table: keyof Tables, key: string, owners: Set<string> }>()
  function include(owner: string, table: keyof Tables, key: string) {
    if (!Object.hasOwn(archive[table], key)) throw Error('Missing ' + table + '/' + key + ' for ' + owner)
    const id = table + '/' + key
    const resource = resources.get(id) ?? { table, key, owners: new Set<string>() }
    resource.owners.add(owner)
    resources.set(id, resource)
  }

  const events = Object.values(definitions) as EventFile[]
  for (const { id, playback } of events.sort((a, b) => a.id.localeCompare(b.id, 'en'))) {
    const owner = 'event-' + id
    const compounds = new Set<string>()
    function molecule(name?: string | null) {
      if (!name || compounds.has(name)) return
      compounds.add(name)
      include(owner, 'compounds', name)
      const model = compound(name)
      if ('ester' in model && model.ester) {
        molecule(model.ester.backbone)
        model.ester.chains.forEach(molecule)
      }
    }
    if (playback.recording) {
      include(owner, 'recordings', playback.recording)
      if (Object.hasOwn(archive.transports, playback.recording)) include(owner, 'transports', playback.recording)
    }
    for (const table of ['amounts', 'delivery', 'disposition', 'turnover'] as const) {
      for (const tag of Object.keys(archive[table])) if (tag.startsWith(id + '/')) include(owner, table, tag)
    }
    for (const key of bindingKeys(playback)) {
      include(owner, 'sites', key)
      molecule(archive.sites[key].compound)
    }
    for (const phase of [playback.solutes].flat()) Object.values(phase ?? {}).forEach(molecule)
    molecule('water')
    // The plasma and red cell environments use these two background protein envelopes.
    for (const carrier of ['albumin', 'unloaded']) {
      include(owner, 'scenes', carrier)
      include(owner, 'proteins', scene(carrier).structure)
    }
    if (playback.kind !== 'recorded') continue
    const effect = playback.transport?.effect
    if (effect === 'gastric') include(owner, 'structures', 'pump')
    if (effect === 'diuresis') include(owner, 'structures', 'nkcc2')
    if (effect === 'block') include(owner, 'structures', 'channel')
    if ([playback.pathway].flat().some(path => path?.areas.includes('lipoprotein')))
      include(owner, 'structures', 'lipoprotein')
    if (!playback.molecular) continue
    for (const program of [playback.molecular].flat()) {
      for (const anchor of [program, ...program.then ?? []]) {
        for (const step of [anchor, ...anchor.next ?? []]) {
          const script = scene(step.scene)
          include(owner, 'scenes', step.scene)
          include(owner, 'proteins', script.structure)
          if (script.comparison) include(owner, 'proteins', script.comparison)
          script.compounds?.forEach(molecule)
          script.isolates?.forEach(molecule)
          const group = protein(script.structure).group
          if (group && !script.omitLigand) {
            molecule(group.chemical)
            group.others?.forEach(molecule)
          }
        }
      }
    }
  }
  for (const body of Object.keys(archive.anatomy)) {
    include('anatomy-' + body, 'anatomy', body)
    include('anatomy-' + body, 'routes', 'anatomy-' + body)
    include('vessels-' + body, 'routes', body)
    include('vessels-' + body, 'vessels', body)
  }

  // Store a structure once, even when it participates in several events.
  const packs = new Map<string, Pack>()
  for (const { table, key, owners } of resources.values()) {
    const group = [...owners].sort().join('/')
    const pack = packs.get(group) ?? {}
    const rows = pack[table] ??= {}
    const values: Record<string, unknown> = archive[table]
    rows[key] = values[key]
    packs.set(group, pack)
  }
  mergeSmall(packs)
  const folder = 'public/assets/'
  mkdirSync(folder, { recursive: true })
  const current = new Set<string>()
  for (const [group, pack] of packs) {
    const json = JSON.stringify(pack)
    const hash = createHash('sha256').update(json).digest('hex')
    for (const owner of group.split('/')) (index.groups[owner] ??= []).push(hash)
    const name = 'data-' + hash + '.json'
    current.add(name)
    writeFileSync(folder + name, json)
  }
  for (const name of readdirSync(folder)) {
    if (/^data-[a-f0-9]{64}\.json$/.test(name) && !current.has(name)) unlinkSync(folder + name)
  }
  writeFileSync('assets/datasets.json', JSON.stringify({ ...index, definitions }))
}
