import { defineConfig, devices } from '@playwright/test';

// Locally you can reuse an installed Chrome: PW_CHANNEL=chrome npm run smoke
const channel = process.env.PW_CHANNEL;
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: 'http://localhost:4173',
    channel,
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: [{
    command: 'npm run build -w @vr/client && npx vite preview --port 4173 --strictPort -c apps/client/vite.config.ts apps/client',
    port: 4173,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  }, {
    command: 'node --import tsx apps/server/src/index.ts',
    env: { PORT: '18787', VR_HOST: '127.0.0.1' },
    url: 'http://127.0.0.1:18787/health',
  }],
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel, viewport: { width: 1280, height: 720 } } },
    { name: 'mobile', use: { ...devices['Pixel 7 landscape'], channel } },
  ],
});
