import type { Snapshot } from '#player'
import { apiOrigin } from '../api.ts'
import { createSync, type SyncOptions } from './client.ts'

interface Binding {
  key?: string
  prepare?: SyncOptions['prepare']
  read(): Snapshot | null
  restore(saved: Snapshot): void
  reset?(): void
}

declare global {
  interface Window { humanSync?: ReturnType<typeof bindSync> }
}

export function bindSync({ read, restore, reset, prepare, key }: Binding) {
  let timer: ReturnType<typeof setTimeout> | undefined, next = 0
  let ignored: string | null = null, error: string | null = null
  const listeners = new AbortController()
  const initial = new AbortController()
  const sync = createSync({ key, prepare, beforePull, onPull: apply })

  function apply(snapshot: Snapshot | null) {
    initial.abort()
    if (snapshot) restore(snapshot)
    else reset?.()
    ignored = snapshot ? null : JSON.stringify(read())
    error = null
  }

  function capture() {
    clearTimeout(timer)
    timer = undefined
    next = performance.now() + 3000
    try {
      const snapshot = read()
      if (snapshot && (!ignored || JSON.stringify(snapshot) !== ignored)) {
        initial.abort()
        ignored = null
        sync.save(snapshot)
        error = null
      }
    } catch {
      error = 'save-failed'
    }
  }

  function beforePull() {
    capture()
    if (error) throw Error('Player checkpoint unavailable.')
  }

  function checkpoint(playing: boolean) {
    if (playing && performance.now() < next) return
    timer ??= setTimeout(capture, playing ? 0 : 120)
  }

  function wake() {
    if (document.hidden) capture()
    else sync.flush()
  }

  function destroy() {
    initial.abort()
    capture()
    listeners.abort()
    sync.disconnect()
    if (globalThis.window?.humanSync === api) delete window.humanSync
  }

  function clear(action: () => void) {
    clearTimeout(timer)
    timer = undefined
    action()
    apply(null)
  }

  const api = {
    ...sync, checkpoint, capture, destroy,
    cancelRestore: () => initial.abort(),
    status: () => ({ ...sync.status(), player: error }),
    clear() { clear(sync.clear) },
    forget() { clear(sync.forget) },
    connect(origin = apiOrigin || location.origin, code = window.prompt('Enter your Human.exe pairing code')) {
      if (!code) return
      capture()
      return sync.connect(origin, code.trim())
    },
  }

  if (globalThis.window) {
    const options = { signal: listeners.signal }
    window.addEventListener('pagehide', capture, options)
    window.addEventListener('pageshow', wake, options)
    window.addEventListener('online', wake, options)
    document.addEventListener('visibilitychange', wake, options)
    window.humanSync = api
  }
  try {
    const snapshot = sync.load()
    if (snapshot && prepare) {
      void prepare(snapshot, initial.signal).then(() => {
        if (initial.signal.aborted || read()) return
        try { apply(snapshot) } catch { error = 'restore-failed' }
      }).catch(() => {
        if (!initial.signal.aborted) error = 'restore-failed'
      })
    } else if (snapshot) apply(snapshot)
  } catch {
    error = 'restore-failed'
  }
  return api
}
