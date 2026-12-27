import { readdirSync, readFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

function readFolder(folder: string): Record<string, unknown> {
  const root = fileURLToPath(new URL('../../data/' + folder + '/', import.meta.url))
  return Object.fromEntries(readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter(file => file.endsWith('.json'))
    .map(file => [file.split(sep).join('/'), JSON.parse(readFileSync(resolve(root, file), 'utf8'))]))
}

export const definitions = readFolder('events')
export const recordings = readFolder('recordings')
export const transports = readFolder('transport')
