import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  use: {
    ...devices['iPhone 15'],
    defaultBrowserType: 'chromium',
    baseURL: 'http://localhost:4173',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: 'npm run demo:preview',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
  },
});
