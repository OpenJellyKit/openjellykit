import { defineConfig } from '@playwright/test';

/*
 * A nested run for e2e/smoke.spec.ts ("a retried route still gets a reused page"): CI's retry and
 * trace settings, against the server the outer run already started (E2E_PROBE_BASE_URL).
 */
export default defineConfig({
  testDir: '.',
  testMatch: /retried\.probe\.ts$/,
  retries: 1,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: process.env.E2E_PROBE_BASE_URL, trace: 'on-first-retry' },
});
