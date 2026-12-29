import { resolve } from 'node:path'
import { defineConfig } from 'vite'

const playgroundServer = `http://localhost:${process.env.PLAYGROUND_SERVER_PORT ?? 3030}`

export default defineConfig({
  root: 'playground',
  resolve: {
    // packages/agui imports the core by its published name; the playground
    // builds against live src (same alias as vitest.config.ts)
    alias: { '@baruch-eric/stream-ui': resolve(__dirname, 'src/index.ts') },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: playgroundServer, changeOrigin: true },
      // The trailing slash matters: a bare '/agui' is a prefix match, so it
      // would send the /agui.html page to the API server, which answers 404.
      '/agui/': { target: playgroundServer, changeOrigin: true },
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'playground/index.html'),
        agui: resolve(__dirname, 'playground/agui.html'),
      },
    },
  },
})
