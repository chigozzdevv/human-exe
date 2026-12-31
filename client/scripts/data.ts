import { readdirSync, readFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Archive, Tables } from '../src/simulation/archive.ts'
import { pulmonaryContacts } from './neural/contacts.ts'
import exercise from '../../data/recordings/activities/exercise.json' with { type: 'json' }
import sites from '../../data/parameters/sites.json' with { type: 'json' }
import proteins from '../../data/parameters/molecular/proteins.json' with { type: 'json' }
import compounds from '../../data/parameters/molecular/compounds.json' with { type: 'json' }
import scenes from '../../data/parameters/molecular/scenes.json' with { type: 'json' }
import pump from '../../data/parameters/pump.json' with { type: 'json' }
import nkcc2 from '../../data/parameters/nkcc2.json' with { type: 'json' }
import channel from '../../data/parameters/channel.json' with { type: 'json' }
import lipoprotein from '../../data/parameters/lipoprotein.json' with { type: 'json' }
import amounts from '../../data/parameters/amounts.json' with { type: 'json' }
import delivery from '../../data/parameters/delivery.json' with { type: 'json' }
import disposition from '../../data/parameters/disposition.json' with { type: 'json' }
import turnover from '../../data/parameters/turnover.json' with { type: 'json' }
import nerves from '../../data/parameters/nerves.json' with { type: 'json' }
import plexus from '../../data/parameters/plexus.json' with { type: 'json' }
import urinary from '../../data/parameters/urinary.json' with { type: 'json' }
import pelvic from '../../data/parameters/iliac.json' with { type: 'json' }
import viscera from '../../data/parameters/viscera.json' with { type: 'json' }

function readFolder(folder: string): Record<string, unknown> {
  const root = fileURLToPath(new URL('../../data/' + folder + '/', import.meta.url))
  return Object.fromEntries(readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter(file => file.endsWith('.json'))
    .map(file => [file.split(sep).join('/'), JSON.parse(readFileSync(resolve(root, file), 'utf8'))]))
}

export const definitions = readFolder('events')
export const recordings = readFolder('recordings')
export const transports = readFolder('transport')

const resting = (name: string) => exercise.tracks[0].groups.find(g => g.name === name)!.series[0].values[0]
const vessels = Object.fromEntries(Object.entries(readFolder('parameters/vessels'))
  .map(([file, rows]) => [file.slice(0, -5), rows]))
export const changes = [...pelvic.changes, ...viscera.changes]
const anatomy: Tables['anatomy'] = {}
const routes: Tables['routes'] = {}
for (const body of ['female', 'male'] as const) {
  const cables = nerves[body] as Tables['anatomy'][string]['nerves']
  let fitted: typeof cables | undefined
  anatomy[body] = {
    get nerves() { return fitted ??= body === 'female' ? pulmonaryContacts(cables) : cables },
    plexus: plexus[body], urinary: urinary[body],
  }
  for (const id of [body, `anatomy-${body}`] as const) {
    routes[id] = { pelvic: pelvic.set[id], viscera: viscera.set[id], prior: pelvic.volumes[body].length, volumes: viscera.volumes[body] }
  }
}
export const archive: Archive = {
  recordings, transports, amounts, delivery, disposition, turnover,
  sites: sites as Tables['sites'], proteins: proteins as Tables['proteins'],
  scenes: scenes as Tables['scenes'], compounds: compounds as Tables['compounds'],
  structures: { pump, nkcc2, channel, lipoprotein },
  anatomy, routes,
  vessels: vessels as Tables['vessels'],
  resting: { pulse: resting('Heart rate'), breaths: resting('Breathing rate') },
}
