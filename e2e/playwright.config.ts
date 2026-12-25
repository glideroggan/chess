import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  globalSetup: './global-setup.ts',
  workers: 1,
  reporter: [['list']],
  timeout: 120_000,
  use: { browserName: 'chromium' },
});
