import { defineConfig, devices } from '@playwright/test';

// Builds the web app against the in-memory mock API (e2e/mock-api) on its own ports, so it never touches a real backend.
const MOCK = 'http://localhost:4010';
const WEB = 'http://localhost:3100';

export default defineConfig({
  testDir: './e2e/specs',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: { baseURL: WEB, trace: 'retain-on-failure', ...devices['Pixel 7'] },
  webServer: [
    { command: 'node e2e/mock-api/server.mjs', url: `${MOCK}/v1/meta`, reuseExistingServer: !process.env.CI },
    {
      command: 'npm run build && npx next start -p 3100',
      url: `${WEB}/healthz`,
      timeout: 600_000,
      reuseExistingServer: false,
      env: { NEXT_PUBLIC_API_URL: MOCK, API_INTERNAL_URL: MOCK, NEXT_PUBLIC_SITE_URL: WEB, IRL_ALLOW_INSECURE_COOKIES: 'true', NEXT_TELEMETRY_DISABLED: '1' },
    },
  ],
});
