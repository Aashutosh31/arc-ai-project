import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'
import { themeBootstrapScript } from './src/theme/bootstrap.js'

const catalog = JSON.parse(readFileSync(new URL('../shared/themes.json', import.meta.url), 'utf8'))
const themeStartup = {
  name: 'arc-theme-startup',
  transformIndexHtml: {
    order: 'pre',
    handler: () => [{
      tag: 'script',
      attrs: { id: 'arc-theme-startup' },
      children: themeBootstrapScript(catalog.themes.map(({ id }) => id), catalog.defaultId),
      injectTo: 'head-prepend',
    }],
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [themeStartup, react(), tailwindcss()],
})
