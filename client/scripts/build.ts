import './prepare.ts'
import { release } from './release.ts'
import { readFileSync, writeFileSync } from 'node:fs'
import { build } from 'vite'
import ts from 'typescript'

const read = (name: string) => readFileSync(name, 'utf8')
await build()
const html = read('dist/index.html')
const script = html.match(/<script [^>]*src="\.\/([^"]+\.js)"[^>]*><\/script>/)
const style = html.match(/<link [^>]*href="\.\/([^"]+\.css)"[^>]*>/)
if (!script || !style) throw Error('Expected one JavaScript module and a stylesheet')
function embedded(manifest: string, prefix: string) {
  return Object.keys(JSON.parse(read('assets/' + manifest + '.json'))).map(id => {
    const encoded = readFileSync('assets/' + id + '.bin.gz', 'base64')
    return '<script type="application/octet-stream" id="' + prefix + '-' + id + '">' + encoded + '</script>'
  })
}
const data = [...embedded('geometry', 'mesh'), ...embedded('atlas', 'atlas'), ...embedded('interiors','interior')]
const bundle = read('dist/' + script[1]).replaceAll('</script', '<\\/script')
const offline = html.replace(script[0], '')
  .replace(style[0], () => '<style>' + read('dist/' + style[1]) + '</style>')
  .replace('</body>', () => data.join('\n') + '<script type="module">' + bundle + '</script></body>')
writeFileSync('index.html', offline)
const probe = ts.transpileModule(read('scripts/browser.ts'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText.replace(/export\s*\{\s*\};?\s*$/, '')
const { library } = await import('#events')
writeFileSync('assets/browser.js', '((eventIds) => {\n' + probe + '\n})(' + JSON.stringify([...library.keys()]) + ')')
release([...library.keys()])
console.log('Offline app ·', Buffer.byteLength(offline), 'bytes')
