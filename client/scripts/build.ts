import './prepare.ts'
import { release } from './release.ts'
import { readFileSync, writeFileSync } from 'node:fs'
import { build } from 'vite'

const read = (name: string) => readFileSync(name, 'utf8')
await build()
const html = read('dist/index.html')
const script = html.match(/<script [^>]*src="\.\/([^"]+\.js)"[^>]*><\/script>/)
const style = html.match(/<link [^>]*href="\.\/([^"]+\.css)"[^>]*>/)
if (!script || !style) throw Error('Expected one JavaScript module and a stylesheet')
function embedded(manifest: string, prefix: string) {
  const packs:Record<string,{sha256:string}>=JSON.parse(read('assets/'+manifest+'.json'))
  return Object.entries(packs).map(([id,{sha256}]) => {
    const encoded = readFileSync('public/models/'+id+'.'+sha256+'.bin', 'base64')
    return '<script type="application/octet-stream" id="' + prefix + '-' + id + '">' + encoded + '</script>'
  })
}
const data = [...embedded('geometry', 'mesh'), ...embedded('atlas', 'atlas'), ...embedded('interiors','interior')]
const bundle = read('dist/' + script[1]).replaceAll('</script', '<\\/script')
const offline = html.replace(script[0], '')
  .replace(style[0], () => '<style>' + read('dist/' + style[1]) + '</style>')
  .replace('</body>', () => data.join('\n') + '<script type="module">' + bundle + '</script></body>')
writeFileSync('index.html', offline)
const { library } = await import('#events')
const { intentCatalog } = await import('./intents.ts')
writeFileSync('dist/intents.json', JSON.stringify(intentCatalog()))
const probe = await build({
  configFile: false, logLevel: 'warn', define: {
    preparations: JSON.stringify(Object.fromEntries([...library].map(([id, entry]) => [id, entry.tracks.length]))),
  },
  build: { write: false, lib: { entry: 'scripts/browser.ts', formats: ['iife'], name: 'browserCheck' } },
})
const output = (Array.isArray(probe) ? probe[0] : probe)
if (!('output' in output) || output.output[0].type !== 'chunk') throw Error('Missing browser check')
writeFileSync('assets/browser.js', output.output[0].code)
release([...library.keys()])
console.log('Offline app ·', Buffer.byteLength(offline), 'bytes')
