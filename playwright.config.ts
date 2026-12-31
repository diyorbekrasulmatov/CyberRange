import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4318';
const executablePath = process.env.CHROMIUM_PATH ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 8,
  timeout: process.env.CI ? 180_000 : 60_000,
  reporter: [['list']],
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        launchOptions: executablePath ? { executablePath } : undefined,
      },
    },
    { name: 'firefox', use: { browserName: 'firefox' }, grep: /@cross-browser/ },
    { name: 'webkit', use: { browserName: 'webkit' }, grep: /@cross-browser/ },
  ],
  // Tests run against the production build, never the dev server.
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: 'npm run preview', url: baseURL, reuseExistingServer: false },
});
