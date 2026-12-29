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
    // happy-dom fetches the stylesheets and scripts a parsed page links to.
    // The playground pages link Google Fonts, so a test that parses one would
    // wait on the network. No test here needs a linked file loaded. The third
    // setting keeps happy-dom from logging an error for each file it skips.
    environmentOptions: {
      happyDOM: {
        settings: {
          disableCSSFileLoading: true,
          disableJavaScriptFileLoading: true,
          handleDisabledFileLoadingAsSuccess: true,
        },
      },
    },
    include: [
      'src/**/*.test.ts',
      'playground/**/*.test.ts',
      'api/**/*.test.ts',
      'scripts/**/*.test.ts',
      'packages/*/src/**/*.test.ts',
    ],
  },
})
