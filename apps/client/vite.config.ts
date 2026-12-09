import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// BASE_PATH is set by the GitHub Pages workflow (e.g. "/parkour-pvp/").
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  resolve: { alias: { '@vr/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
    rollupOptions: { output: { manualChunks: { three: ['three'] } } },
  },
  server: { port: 5173, host: true },
});
