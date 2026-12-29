import { createHash } from 'node:crypto'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'

const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const list = (dir: string) => readdirSync(dir, { recursive: true, encoding: 'utf8', withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => (entry.parentPath + sep + entry.name).slice(dir.length + 1).split(sep).join('/')).sort()

export function release(events: string[], root = process.cwd()) {
  const data = resolve(root, '../data')
  const output = resolve(root, 'dist')
  const sources = createHash('sha256')
  for (const file of list(data)) {
    if (!file.endsWith('.json')) continue
    sources.update(file).update('\0').update(hash(readFileSync(resolve(data, file))))
  }
  const wasm = JSON.parse(readFileSync(resolve(root, 'assets/engine.json'), 'utf8')).wasm
  const files: Record<string, string> = {}
  for (const file of list(output)) {
    if (file === 'release.json' || file.endsWith('.gz') || file.endsWith('.br')) continue
    const path = resolve(output, file)
    const data = readFileSync(path)
    files[file] = hash(data)
    if (file.startsWith('models/')) {
      if (!file.endsWith('.' + files[file] + '.bin')) throw Error('Model integrity failure for ' + file)
    } else {
      const compressed = gzipSync(data, { level: 9 })
      writeFileSync(path + '.gz', compressed)
      files[file + '.gz'] = hash(compressed)
      if (file.endsWith('.js')) {
        const br = brotliCompressSync(data, { params: {
          [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
          [constants.BROTLI_PARAM_QUALITY]: 10,
        } })
        writeFileSync(path + '.br', br)
        files[file + '.br'] = hash(br)
      }
    }
  }
  const manifest = {
    schema: 1, engine: hash(Buffer.from(wasm, 'base64')), data: sources.digest('hex'), events, files,
  }
  const json = JSON.stringify(manifest) + '\n'
  writeFileSync(resolve(output, 'release.json'), json)
  console.log('Release', hash(Buffer.from(json)))
}
