import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  root: '.',
  resolve: {
    // packages/* import the core by its published name; tests run against live src
    alias: { '@baruch-eric/stream-ui': resolve(__dirname, 'src/index.ts') },
  },
  test: {
    environment: 'happy-dom',
    include: [
      'src/**/*.test.ts',
      'playground/**/*.test.ts',
      'api/**/*.test.ts',
      'scripts/**/*.test.ts',
      'packages/*/src/**/*.test.ts',
    ],
  },
})
