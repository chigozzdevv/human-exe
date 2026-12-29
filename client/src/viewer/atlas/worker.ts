import { decode, type Payload } from './restore.ts'

self.onmessage = async ({ data }: MessageEvent<Payload>) => {
  try {
    const buffer = await decode(data)
    self.postMessage(buffer, { transfer: [buffer] })
  } catch {
    self.postMessage(null)
  }
}
