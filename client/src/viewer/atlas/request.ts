import type { ArteryView } from './state.ts'
import type { Body } from '#player'
import { nerves } from '../../simulation/nerves.ts'
import { structures, type Scale, type System } from './catalog.ts'

export type Destination =
  | { trip: true }
  | { head: true }
  | { artery: ArteryView }
  | { system: System }
  | { scale: Scale, key: string | null }

function index(body: Body) {
  const map = new Map<string, { label: string, destination: Destination }>()
  const add = (key: string, label: string, destination: Destination) => map.set(key, { label, destination })
  for (const scale of ['body', 'brain', 'cortical'] as const) {
    for (const { key, label } of structures(body, scale)) add(key, label, { scale, key })
  }
  for (const [kind, name] of Object.entries(nerves)) {
    const key = 'nerve_' + kind
    add(key, name, { scale: 'body', key })
  }
  const systems: Record<System, string> = {
    all: 'Whole body', skeleton: 'Skeleton', muscles: 'Muscles', vessels: 'Blood vessels',
    nerves: 'Nervous system', organs: 'Internal organs',
  }
  for (const system of Object.keys(systems) as System[]) add(system, systems[system], { system })
  add('head', 'Head', { head: true })
  add('brain', 'Brain', { scale: 'brain', key: null })
  add('cortical', 'Cortical cells', { scale: 'cortical', key: null })
  add('trip', 'Body to cortical cells and back', { trip: true })
  add('cutaway', 'Cerebral arteriole', { artery: 'cutaway' })
  add('lumen', 'Inside a cerebral arteriole', { artery: 'lumen' })
  add('wall', 'Arteriole wall', { artery: 'wall' })
  return map
}

const targets = { female: index('female'), male: index('male') }

export function anatomy(body: Body) {
  return Object.fromEntries(Array.from(targets[body], ([id, { label }]) => [id, label]))
}

export function destination(key: string, body: Body) {
  return targets[body].get(key)?.destination
}
