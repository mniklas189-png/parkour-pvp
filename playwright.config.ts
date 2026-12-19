import { defineConfig, devices } from '@playwright/test';

// Locally you can reuse an installed Chrome: PW_CHANNEL=chrome npm run smoke
const channel = process.env.PW_CHANNEL;
export default defineConfig({
  testDir: 'tests/e2e',
  // Two simultaneous SwiftShader instances compete for the same CPU on small CI runners.
  workers: 1,
  timeout: 90_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: 'http://127.0.0.1:14173',
    channel,
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: [{
    command: 'npm run build -w @vr/client && npx vite preview --host 127.0.0.1 --port 14173 --strictPort -c apps/client/vite.config.ts apps/client',
    port: 14173,
    env: { VITE_SERVER_URL: 'http://127.0.0.1:18787' },
    timeout: 120_000,
  }, {
    command: 'node --import tsx apps/server/src/index.ts',
    env: { PORT: '18787', VR_HOST: '127.0.0.1', DATABASE_URL: '', VR_DATA_DIR: './test-results/vr-data' },
    url: 'http://127.0.0.1:18787/health',
  }],
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel, viewport: { width: 1280, height: 720 } } },
    { name: 'mobile', use: { ...devices['Pixel 7 landscape'], channel } },
  ],
});
