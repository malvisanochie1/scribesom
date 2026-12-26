import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  resolve: { alias: { '@shared': path('../shared/src'), zod: path('./node_modules/zod') } },
  server: { fs: { allow: ['..'] } },
  test: {
    root: path('..'),
    include: ['backend/tests/**/*.test.ts'],
    testTimeout: 30000,
  },
});
