import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@shared': path('../shared/src'),
      '@': path('./src'),
      zod: path('./node_modules/zod'),
    },
  },
  test: { include: ['src/**/*.test.ts'], testTimeout: 20000 },
});
