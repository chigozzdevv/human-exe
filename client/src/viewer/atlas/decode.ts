import { decode, type Payload } from './restore.ts'

let supported = typeof Worker !== 'undefined'

export async function unpackAtlas(payload: Payload, signal?: AbortSignal) {
  signal?.throwIfAborted()
  if (!supported || payload.file.bytes < 512 * 1024) return decode(payload)
  let worker: Worker
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  } catch {
    supported = false
    return decode(payload)
  }
  let cancel: () => void
  let timer: number
  try {
    const buffer = await new Promise<ArrayBuffer | null>((resolve, reject) => {
      const fallback = () => { supported = false; resolve(null) }
      timer = window.setTimeout(fallback, 15000)
      cancel = () => reject(signal!.reason)
      signal?.addEventListener('abort', cancel, { once: true })
      worker.onmessage = ({ data }: MessageEvent<ArrayBuffer | null>) => {
        if (data === null) fallback()
        else if (data instanceof ArrayBuffer && data.byteLength === payload.file.bytes) resolve(data)
        else reject(Error('Invalid atlas geometry'))
      }
      worker.onerror = event => { event.preventDefault(); fallback() }
      worker.onmessageerror = fallback
      try { worker.postMessage(payload) } catch { fallback() }
    })
    signal?.throwIfAborted()
    return buffer ?? decode(payload)
  } finally {
    clearTimeout(timer!)
    worker.terminate()
    signal?.removeEventListener('abort', cancel!)
  }
}
