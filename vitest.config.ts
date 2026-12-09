import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: { alias: { '@shared': r('./src/shared'), '@web': r('./src/web'), '@server': r('./src/server') } },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 30000, hookTimeout: 60000 },
});
