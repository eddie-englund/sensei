import { fileURLToPath, URL } from 'node:url'

import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import tailwindcss from '@tailwindcss/vite'
import vueRouter from 'vue-router/vite'

// Link-preview services (Slack, iMessage, X) need absolute URLs for the page
// and the image. `%SITE_URL%` in index.html becomes VITE_SITE_URL. Without the
// variable, the URLs stay relative to the root.
function siteUrl(): Plugin {
  let url = ''
  return {
    name: 'site-url',
    configResolved(config) {
      url = (config.env.VITE_SITE_URL ?? '').replace(/\/+$/, '')
    },
    transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', url),
  }
}

export default defineConfig({
  plugins: [
    vueRouter(),     // Must be before vue()
    vue(),
    vueDevTools(),
    tailwindcss(),
    siteUrl(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
