import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'
import { parseApiOrigin } from './src/api.ts'

const read = (path: string) => readFileSync(path, 'utf8')
const chunks = [
  { name: 'geometry', test: /node_modules[\\/]three[\\/]build[\\/]three\.core/ },
  { name: 'renderer', test: /node_modules[\\/]three[\\/]/ },
  { name: 'libraries', test: /node_modules[\\/]/ },
  { name: 'reference', test: /assets[\\/](engine|datasets)\.json$/ },
  { name: 'simulation', test: /src[\\/](simulation|player)[\\/]|data[\\/]parameters[\\/]/ },
  { name: 'body', test: /src[\\/]viewer[\\/](atlas[\\/](assets|camera|layers|render)|flow[\\/](streams|cerebral))\.ts$/ },
  { name: 'viewer', test: /src[\\/]viewer[\\/]atlas[\\/]index\.ts$/ },
]
const licenses = ['react', 'react-dom', 'scheduler', 'zustand', 'three', 'tailwindcss', '@fontsource-variable/manrope', '@fontsource/ibm-plex-mono']
  .map(name => read('node_modules/' + name + '/LICENSE'))
  .concat(read('node_modules/meshoptimizer/LICENSE.md'))
  .concat(['license', 'notice'].map(name => read('../data/sources/pulse/' + name + '.txt')))
  .join('\n')

export default defineConfig({
  root: 'src',
  publicDir: '../public',
  plugins: [react(), tailwindcss(), {
    name: 'human-api',
    configResolved({ env, command }) {
      parseApiOrigin(env.VITE_HUMAN_API_URL, command === 'serve' && env.DEV)
    },
  }, {
    name: 'human-credits',
    transformIndexHtml: html => html.replace('</body>', () =>
      '<script id="licenses" type="text/plain">' + licenses.replaceAll('</script', '<\\/script') + '</script></body>'),
  }],
  build: {
    target: 'es2022', outDir: '../dist', emptyOutDir: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: chunks.map((group, index) => ({ ...group, priority: chunks.length - index })),
        },
      },
    },
  },
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    fs: { allow: [resolve('.'), resolve('../data/parameters'), resolve('../studio/assets/atlas/catalog.json')] },
    proxy: { '/api': process.env.HUMAN_API || 'http://127.0.0.1:8787' },
  },
})
