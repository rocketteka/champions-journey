import { defineConfig, devices } from '@playwright/test';

const CJ = process.env.CJ_URL ?? 'http://localhost:5173';
const LMS_API = process.env.API_URL ?? 'http://localhost:3001';
const LMS_WEB = process.env.WEB_URL ?? 'http://localhost:3000';

export default defineConfig({
  testDir: 'tests',
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: CJ,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  metadata: { LMS_API, LMS_WEB },
});
