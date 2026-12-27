import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'

const read = (path: string) => readFileSync(path, 'utf8')
const licenses = ['react', 'react-dom', 'scheduler', 'zustand', 'three', 'tailwindcss', '@fontsource-variable/manrope', '@fontsource/ibm-plex-mono']
  .map(name => read('node_modules/' + name + '/LICENSE'))
  .concat(read('node_modules/meshoptimizer/LICENSE.md'))
  .concat(['license', 'notice'].map(name => read('../data/sources/pulse/' + name + '.txt')))
  .join('\n')

const playbackFiles = ['events', 'recordings', 'transport', 'parameters']
  .map(file => resolve('../data', file))

export default defineConfig({
  root: 'src',
  base: './',
  publicDir: '../public',
  plugins: [react(), tailwindcss(), {
    name: 'human-credits',
    configureServer(server) {
      if (!process.env.HUMAN_API) server.middlewares.use('/api/config', (_, res) => {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ assistant: false, assets: null, sync: false }))
      })
    },
    transformIndexHtml: html => html.replace('</body>', () =>
      '<script id="licenses" type="text/plain">' + licenses.replaceAll('</script', '<\\/script') + '</script></body>'),
  }],
  build: {
    target: 'es2022', outDir: '../dist', emptyOutDir: true, modulePreload: false,
    assetsInlineLimit: 100_000, cssCodeSplit: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    fs: { allow: [resolve('.'), ...playbackFiles, resolve('../studio/assets/atlas/catalog.json')] },
    proxy: process.env.HUMAN_API ? { '/api': process.env.HUMAN_API } : undefined,
  },
})
