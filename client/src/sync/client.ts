import type { Snapshot } from '#player'
import type { Local, Remote } from './storage.ts'
import { openStorage, checkRecord } from './storage.ts'

interface Connection {
  url: URL
  code: string
  signal: AbortSignal
  controller: AbortController
  paired: boolean
}
export interface SyncOptions {
  key?: string
  prepare?: (data: Snapshot, signal: AbortSignal) => Promise<void>
  beforePull?: () => void
  onPull?: (data: Snapshot | null) => void
}
export interface SyncStatus {
  connected: boolean
  pending: boolean
  revision: number
  storage: ReturnType<typeof openStorage>['fault']
  error: string | number | null
  conflict: boolean
  syncing: boolean
}
type Result = { record: Remote, accepted: boolean } | { error: string | number, retry?: boolean }

function endpoint(origin: string) {
  const url = new URL(origin)
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))
    throw TypeError('Use HTTPS or a loopback address.')
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash)
    throw TypeError('Use the service origin only.')
  return new URL('/api/session', url)
}

async function exchange({ url, code, signal, paired }: Connection, local: Local): Promise<Result> {
  const push = paired && local.account && local.pending
  const headers: Record<string, string> = { Authorization: 'Bearer ' + code }
  if (push) {
    headers['Content-Type'] = 'application/json'
    headers['If-Match'] = '"' + local.account + '.' + local.revision + '"'
  }
  const response = await fetch(url, {
    method: push ? 'PUT' : 'GET', headers,
    body: push ? JSON.stringify(local.snapshot) : undefined,
    credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  })
  if (response.status !== 200 && response.status !== 412) {
    await response.body?.cancel()
    return { error: response.status, retry: response.status >= 500 || [408, 429].includes(response.status) }
  }
  const record: unknown = await response.json()
  checkRecord(record)
  if ((record.revision === 0 && record.snapshot !== null) ||
      (push && response.ok && JSON.stringify(record.snapshot) !== JSON.stringify(local.snapshot)))
    return { error: 'invalid-response' }
  return { record, accepted: !!push && response.ok }
}

export function createSync({ key, prepare, beforePull, onPull }: SyncOptions = {}) {
  const store = openStorage(key)
  let connection: Connection | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let flight: Promise<SyncStatus> | null = null
  let conflict: Remote | null = null
  let error: number | string | null = null, delay = 1000

  function status(): SyncStatus {
    const { pending, revision } = store.state
    return {
      connected: !!connection, pending, revision, storage: store.fault, error,
      conflict: !!conflict, syncing: !!flight,
    }
  }

  function schedule(ms: number) {
    clearTimeout(timer)
    if (!connection || conflict) return
    timer = setTimeout(flush, ms)
    timer.unref?.()
  }

  function save(snapshot: Snapshot | null) {
    if (store.save(snapshot) && !flight && delay === 1000) schedule(350)
  }

  function disconnect() {
    clearTimeout(timer)
    connection?.controller.abort()
    connection = flight = conflict = null
    error = null
    delay = 1000
  }

  function confirm({ account, revision }: Remote, pending: boolean) {
    store.write({ account, revision, pending })
  }

  function adopt({ account, revision, snapshot }: Remote) {
    onPull?.(structuredClone(snapshot))
    store.write({ account, revision, snapshot, pending: false })
  }

  function reconcile(sent: Local, { record, accepted }: Extract<Result, {record: Remote}>) {
    const { account, revision, snapshot } = record
    if (sent.account && sent.account !== account) {
      disconnect()
      error = 'different-account'
      return
    }
    if (revision < sent.revision) {
      error = 'older-server'
      return
    }
    if (accepted) {
      confirm(record, store.state.snapshot !== sent.snapshot)
      return
    }
    if (sent.account && revision === sent.revision) return
    beforePull?.()
    const local = store.state
    if (JSON.stringify(local.snapshot) === JSON.stringify(snapshot)) confirm(record, false)
    else if (revision === 0) confirm(record, true)
    else if (local.pending) conflict = record
    else adopt(record)
  }

  async function run(active: Connection) {
    while (active === connection) {
      const sent = store.state
      if (!store.current() || store.fault) {
        error = 'check-storage'
        return
      }
      let result: Result
      try {
        result = await exchange(active, sent)
      } catch {
        result = { error: 'network', retry: true }
      }
      if (active !== connection) return
      if ('error' in result) {
        if (result.error === 401 || result.error === 403) disconnect()
        error = result.error
        if (result.retry) {
          schedule(delay)
          delay = Math.min(delay * 2, 60000)
        }
        return
      }
      if (!store.current()) {
        error = 'check-storage'
        return
      }
      error = null
      delay = 1000
      try {
        const { record, accepted } = result
        if (prepare && !accepted && record.snapshot && (!sent.account || sent.account === record.account) &&
          record.revision > sent.revision && JSON.stringify(record.snapshot) !== JSON.stringify(store.state.snapshot)) {
          await prepare(record.snapshot, active.signal)
          if (connection !== active) return
          if (!store.current() || store.fault) { error = 'check-storage'; return }
        }
        reconcile(sent, result)
      } catch {
        if (connection === active) error = 'player-rejected'
        return
      }
      if (error || conflict) return
      active.paired = true
      if (!store.state.pending) {
        schedule(15000)
        return
      }
    }
  }

  function flush() {
    if (!connection || conflict) return Promise.resolve(status())
    clearTimeout(timer)
    const active = connection
    flight ??= run(active).then(() => {
      if (active === connection) flight = null
      return status()
    })
    return flight
  }

  function connect(origin: string, code: string) {
    const url = endpoint(origin)
    if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(code))
      throw TypeError('Invalid pairing code.')
    disconnect()
    const controller = new AbortController()
    connection = { url, code, paired: false, signal: controller.signal, controller }
    return flush()
  }

  function resolve(choice: "local" | "remote") {
    if (!conflict || !['local', 'remote'].includes(choice))
      throw TypeError('Choose local or remote for an active conflict.')
    if (!store.current()) throw Error('Reload to read the latest saved session.')
    if (choice === 'remote') adopt(conflict)
    else {
      beforePull?.()
      confirm(conflict, true)
    }
    conflict = null
    return flush()
  }

  return {
    load: store.load, save, status, connect, disconnect, flush, resolve,
    remote: () => structuredClone(conflict),
    clear() { save(null) },
    forget() { disconnect(); store.forget() },
  }
}
