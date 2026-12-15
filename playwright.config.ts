import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : 1,

  reporter: 'html',

  use: {
    baseURL: process.env.BASE_URL || `http://localhost:${process.env.E2E_PORT || '3100'}`,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  webServer: process.env.CI
    ? undefined
    : {
        command: `pnpm exec next dev -p ${process.env.E2E_PORT || '3100'}`,
        url: `http://localhost:${process.env.E2E_PORT || '3100'}`,
        reuseExistingServer: !process.env.CI,
        timeout: 120 * 1000,
      },

  timeout: 30 * 1000,
  expect: {
    timeout: 5 * 1000,
  },
})
