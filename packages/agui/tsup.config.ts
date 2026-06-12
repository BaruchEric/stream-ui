import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  clean: true,
  // Resolved by the consumer — never bundled or inlined into the d.ts.
  external: ['@baruch-eric/stream-ui', '@ag-ui/core', 'fast-json-patch'],
})
