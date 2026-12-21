import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@payperpage/core': path.resolve(__dirname, 'packages/core/src/index.ts'),
      '@payperpage/middleware': path.resolve(__dirname, 'packages/middleware/src/index.ts'),
      '@payperpage/agent': path.resolve(__dirname, 'packages/agent/src/index.ts'),
    },
  },
  test: {
    include: ['packages/**/test/**/*.test.ts', 'apps/**/test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 60_000,
    reporters: ['default'],
  },
});
