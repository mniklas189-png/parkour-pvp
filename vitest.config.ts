import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
export default defineConfig({
  resolve: { alias: { '@vr/shared': fileURLToPath(new URL('./packages/shared/src/index.ts', import.meta.url)) } },
  test: { include: ['packages/**/test/**/*.test.ts', 'packages/**/*.test.ts', 'apps/server/**/*.test.ts', 'tests/unit/**/*.test.ts'], environment: 'node' },
});
