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

export async function loadPack(id: string, sha256: string, base: string | null) {
  const path = '/models/' + id + '.' + sha256 + '.bin'
  async function read(url: string) {
    const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(8000) })
    if (!response.ok) throw Error('Model unavailable')
    const bytes = await response.arrayBuffer()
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
