import { randomBytes } from 'node:crypto';
import { defineConfig } from '@playwright/test';

// End-to-end tests run against a throw-away SQLite database and synthetic accounts.
// They use the Chrome already installed on the machine (set E2E_BROWSER=msedge to use Edge).
// A fresh password per run, shared with the servers and the workers through the environment.
process.env.E2E_PASSWORD ||= `Aa1-${randomBytes(18).toString('base64url')}`;

const API_PORT = 8100;
const WEB_PORT = 5174;

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.mjs',
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    channel: process.env.E2E_BROWSER || 'chrome',
    locale: 'ru-RU',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node e2e/start-backend.mjs',
      url: `http://127.0.0.1:${API_PORT}/api/v1/health/ready`,
      timeout: 120_000,
      reuseExistingServer: false,
      env: { E2E_API_PORT: String(API_PORT), E2E_WEB_PORT: String(WEB_PORT), E2E_PASSWORD: process.env.E2E_PASSWORD },
    },
    {
      command: `npx vite --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      url: `http://127.0.0.1:${WEB_PORT}`,
      timeout: 60_000,
      reuseExistingServer: false,
      env: { VITE_PROXY_TARGET: `http://127.0.0.1:${API_PORT}` },
    },
  ],
});
