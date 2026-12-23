import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against the real stack: Next.js (3002) + NestJS API (8020) +
 * PostgreSQL + Redis. Global setup reseeds the synthetic demo tenants first.
 * Locally, Playwright always starts its own API and web app, from the build `make e2e` just made:
 * a server that was already running could be an old build or lack the settings below.
 * `make e2e` refuses to start while 8020 or 3002 is busy. Only CI reuses a running server.
 */
const CI = !!process.env.CI;

/**
 * The API runs with Ask the Mesh on and the scripted fake provider: journeys never call a real
 * model. The suite signs in more than 20 times a minute, so the login limit is raised here the
 * way the integration suites raise it (apps/api/test/env.ts); no journey tests that limit.
 * In CI, a reused API must be started the same way (see docs/TESTING.md).
 */
const API_ENV: Record<string, string> = {
  ...(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined)) as Record<string, string>),
  COPILOT_ENABLED: "true",
  COPILOT_PROVIDER: "fake",
  AUTH_RATE_LIMIT_PER_MINUTE: process.env.AUTH_RATE_LIMIT_PER_MINUTE ?? "200",
};

export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3002",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    viewport: { width: 1440, height: 900 },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: [
    {
      command: "corepack pnpm --filter @workmesh/api start",
      env: API_ENV,
      url: "http://localhost:8020/api/health",
      reuseExistingServer: CI,
      timeout: 120_000,
      stdout: "ignore",
    },
    {
      command: CI ? "corepack pnpm --filter @workmesh/web start" : "corepack pnpm --filter @workmesh/web dev",
      url: "http://localhost:3002/login",
      reuseExistingServer: CI,
      timeout: 180_000,
      stdout: "ignore",
    },
  ],
});
