type Config = { assets: string | null, assistant: boolean, sync: boolean }
const offline: Config = { assets: null, assistant: false, sync: false }
async function configure(): Promise<Config> {
  if (!globalThis.location || location.protocol === 'file:') return offline
  try {
    const response = await fetch('/api/config', { signal: AbortSignal.timeout(2000) })
    if (!response.ok) return offline
    const value = await response.json()
    const assets = typeof value.assets === 'string' && value.assets.startsWith('https://') ? value.assets.replace(/\/+$/, '') : null
    return { assets, assistant: value.assistant === true, sync: value.sync === true }
  } catch { return offline }
}
export const config = configure()

async function download(url: string) {
  const controller = new AbortController()
  const stop = () => controller.abort()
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
    clearTimeout(timer)
  }
}

async function verified(path: string, sha256: string, base: string | null) {
  async function read(url: string) {
    const bytes = await download(url)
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

const transfers = new Map<string, Promise<Uint8Array<ArrayBuffer>>>()
const queue: (() => void)[] = []
let active = 0

async function transfer(path: string, sha256: string, base: string | null) {
  // Waiting for another model to free a connection does not count as a stalled download.
  if (active < 4) active++
  else await new Promise<void>(resolve => queue.push(resolve))
  try {
    return await verified(path, sha256, base)
  } finally {
    const next = queue.shift()
    if (next) next()
    else active--
  }
}

export function loadPack(id: string, sha256: string, base: string | null) {
  const path = '/models/' + id + '.' + sha256 + '.bin'
  const key = (base ?? '') + path
  const current = transfers.get(key)
  if (current) return current
  const pending = transfer(path, sha256, base).finally(() => transfers.delete(key))
  transfers.set(key, pending)
  return pending
}
