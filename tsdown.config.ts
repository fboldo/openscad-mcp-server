import { defineConfig } from 'tsdown';

export default defineConfig({
  // The render worker is loaded at runtime as `dist/render-worker.mjs`
  // (see src/infra/render-runner.ts), so it needs its own flat entry.
  entry: {
    index: 'index.ts',
    'render-worker': 'src/infra/render-worker.ts',
  },
  format: 'esm',
  banner: '#!/usr/bin/env node\n',
  env: { NODE_ENV: 'production' },
});
