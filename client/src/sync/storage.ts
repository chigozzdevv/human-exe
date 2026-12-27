import type { Snapshot } from '#player'

export interface Remote {
  account: string
  revision: number
  snapshot: Snapshot | null
}
export interface Local extends Omit<Remote, 'account'> {
  version: 1
  account: string | null
  pending: boolean
}
type StorageFault = 'unavailable' | 'invalid' | 'changed' | 'write-failed'
const blocked = /^(?:__proto__|prototype|constructor|prompt|question|answer|token|password|credentials|secret|samples|readings|values|raw|text)$/i
const bytes = new TextEncoder()
export const maxBytes = 16384

function validate(value: unknown, depth = 0) {
  if (value === null || typeof value === 'boolean' || Number.isFinite(value)) return
  if (typeof value === 'string' && value.length <= 256) return
  if (!value || typeof value !== 'object' || depth >= 10 ||
      (Object.getPrototypeOf(value) !== Object.prototype && !Array.isArray(value)))
    throw TypeError('Use plain JSON session inputs.')
  if (Array.isArray(value) && value.length > 32) throw RangeError('Session array too large.')
  for (const [key, field] of Object.entries(value)) {
    if (blocked.test(key)) throw TypeError('Unsupported session field: ' + key)
    validate(field, depth + 1)
  }
}

export function encode(snapshot: unknown) {
  if (snapshot !== null) {
    if (typeof snapshot !== 'object' || !snapshot) throw TypeError('Expected a session object.')
    const plan = 'plan' in snapshot ? snapshot.plan : null
    const event = plan && typeof plan === 'object' && 'event' in plan
      ? plan.event : 'event' in snapshot ? snapshot.event : undefined
    if (typeof event !== 'string' || !/^[a-z0-9][a-z0-9-]{0,127}$/i.test(event))
      throw TypeError('Expected a stable event ID.')
    validate(snapshot)
  }
  const json = JSON.stringify(snapshot)
  if (bytes.encode(json).length > maxBytes) throw RangeError('Session exceeds 16 KiB.')
  return json
}

export function checkRecord(record: unknown): asserts record is Remote {
  if (typeof record !== 'object' || !record || !('account' in record) ||
      !('snapshot' in record) || !('revision' in record)) throw TypeError('Invalid session record.')
  const { account, revision, snapshot } = record
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0 ||
      typeof account !== 'string' || !/^[a-f0-9]{64}$/.test(account))
    throw TypeError('Invalid session metadata.')
  encode(snapshot)
}

const empty: Local = { version: 1, account: null, revision: 0, pending: false, snapshot: null }

export function openStorage(key = 'human.session.v1') {
  let storage: Storage, previous: string | null = null, fault: StorageFault | null = null
  let state = empty
  try {
    storage = globalThis.localStorage
    previous = storage.getItem(key)
  } catch {
    fault = 'unavailable'
  }
  if (previous !== null) {
    try {
      const { version, account, revision, pending, snapshot } = JSON.parse(previous)
      if (version !== 1 || typeof pending !== 'boolean') throw TypeError('Invalid save metadata.')
      if (account === null) {
        if (revision !== 0 || !pending || !snapshot) throw TypeError('Invalid local save.')
        encode(snapshot)
      } else checkRecord({ account, revision, snapshot })
      state = { version, account, revision, pending, snapshot }
    } catch {
      fault = 'invalid'
    }
  }

  function current() {
    if (fault === 'unavailable' || fault === 'changed') return false
    try {
      if (storage.getItem(key) === previous) return true
      fault = 'changed'
    } catch {
      fault = 'unavailable'
    }
    return false
  }

  function write(changes: Partial<Local>) {
    state = { ...state, ...changes }
    if (!current()) return
    try {
      const next = state.account || state.snapshot ? JSON.stringify(state) : null
      if (next === null) storage.removeItem(key)
      else storage.setItem(key, next)
      previous = next
      fault = null
    } catch {
      fault = 'write-failed'
    }
  }

  return {
    get state() { return state },
    get fault() { return fault },
    current, write,
    forget() { write(empty) },
    load() { return structuredClone(state.snapshot) },
    save(snapshot: Snapshot | null) {
      const json = encode(snapshot)
      const changed = json !== JSON.stringify(state.snapshot)
      if (!changed && fault !== 'invalid' && fault !== 'write-failed') return false
      write({ snapshot: JSON.parse(json), pending: changed ? !!snapshot || !!state.account : state.pending })
      return changed
    },
  }
}
