type Config = { assets: string | null, assistant: boolean, sync: boolean }
const unavailable: Config = { assets: null, assistant: false, sync: false }
export async function configure(): Promise<Config> {
  if (!globalThis.location) return unavailable
  try {
    const response = await fetch('/api/config', { signal: AbortSignal.timeout(2000) })
    if (!response.ok) return unavailable
    const value = await response.json()
    const assets = typeof value.assets === 'string' && value.assets.startsWith('https://') ? value.assets.replace(/\/+$/, '') : null
    return { assets, assistant: value.assistant === true, sync: value.sync === true }
  } catch { return unavailable }
}
export const config = configure()

async function download(url: string, owner?: AbortSignal) {
  owner?.throwIfAborted()
  const controller = new AbortController()
  const stop = () => controller.abort()
  owner?.addEventListener('abort', stop, { once: true })
  let timer = setTimeout(stop, 8000)
  try {
    const response = await fetch(url, { credentials: 'omit', signal: controller.signal })
    if (!response.ok || !response.body) throw Error('Model unavailable')
    // A large atlas can take several timeout periods while still making steady progress.
    const bytes = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, stream) {
        if (chunk.byteLength) {
          clearTimeout(timer)
          timer = setTimeout(stop, 8000)
        }
        stream.enqueue(chunk)
      },
    }))
    return await new Response(bytes).arrayBuffer()
  } finally {
    owner?.removeEventListener('abort', stop)
    clearTimeout(timer)
  }
}

async function verified(path: string, sha256: string, base: string | null, owner?: AbortSignal) {
  async function read(url: string) {
    const bytes = await download(url, owner)
    owner?.throwIfAborted()
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
    if (hex !== sha256) throw Error('Model integrity check failed')
    return new Uint8Array(bytes)
  }
  if (base) {
    return read(base + path).catch(() => read('.' + path))
  }
  return read('.' + path)
}

type Transfers = Map<string, Promise<Uint8Array<ArrayBuffer>>>
const shared: Transfers = new Map()
const pending = new WeakMap<AbortSignal, Transfers>()
const queue: (() => void)[] = []
let active = 0

async function transfer(path: string, sha256: string, base: string | null, owner?: AbortSignal) {
  owner?.throwIfAborted()
  // Waiting for another model to free a connection does not count as a stalled download.
  if (active < 4) active++
  else await new Promise<void>((resolve, reject) => {
    function start() {
      owner?.removeEventListener('abort', cancel)
      resolve()
    }
    function cancel() {
      queue.splice(queue.indexOf(start), 1)
      reject(owner!.reason)
    }
    queue.push(start)
    owner?.addEventListener('abort', cancel, { once: true })
  })
  try {
    return await verified(path, sha256, base, owner)
  } finally {
    const next = queue.shift()
    if (next) next()
    else active--
  }
}

function load(path: string, sha256: string, base: string | null, owner?: AbortSignal) {
  const transfers: Transfers = owner ? pending.get(owner) ?? new Map() : shared
  if (owner) pending.set(owner, transfers)
  const key = (base ?? '') + path
  const current = transfers.get(key)
  if (current) return current
  const loading = transfer(path, sha256, base, owner).finally(() => transfers.delete(key))
  transfers.set(key, loading)
  return loading
}

export function loadPack(id: string, sha256: string, base: string | null, owner?: AbortSignal) {
  return load('/models/' + id + '.' + sha256 + '.bin', sha256, base, owner)
}

export async function loadDataset(sha256: string, owner?: AbortSignal) {
  const bytes = await load('/assets/data-' + sha256 + '.json', sha256, null, owner)
  return JSON.parse(new TextDecoder().decode(bytes))
}
