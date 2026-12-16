// Browser tests against the site's own build: security headers and accessibility (axe).
// Looks (screenshots, visual regressions) are not tested here.
//
// The site is built with its core and CMS pointing at a stand-in (e2e/stand-in-core.mjs):
//   API_BASE_URL=http://127.0.0.1:48711 CMS_URL=http://127.0.0.1:48711/api \
//   NEXT_PUBLIC_FORMS_URL=http://127.0.0.1:48711 npm run build
//   npx playwright test
// Playwright then starts the stand-in and the standalone server itself. Chromium only.

import { defineConfig, devices } from "@playwright/test";

const CORE_PORT = Number(process.env.E2E_CORE_PORT ?? 48711);
const SITE_PORT = Number(process.env.E2E_SITE_PORT ?? 3100);
const SITE = `http://127.0.0.1:${SITE_PORT}`;
const CORE = `http://127.0.0.1:${CORE_PORT}`;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  use: {
    baseURL: SITE,
    locale: "tr-TR",
    timezoneId: "Europe/Istanbul",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "node e2e/stand-in-core.mjs",
      url: `${CORE}/__e2e/requests`,
      reuseExistingServer: false,
      env: { ...process.env, E2E_CORE_PORT: String(CORE_PORT), E2E_SITE_ORIGIN: SITE },
    },
    {
      command: "node e2e/start-site.mjs",
      url: `${SITE}/sertifika`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ...process.env,
        NODE_ENV: "production",
        PORT: String(SITE_PORT),
        HOSTNAME: "127.0.0.1",
        CMS_URL: `${CORE}/api`,
        NEXTAUTH_URL: SITE,
        // Not a secret: the tests never sign in; NextAuth only needs one to answer.
        NEXTAUTH_SECRET: "e2e-only-not-a-secret",
        KEYCLOAK_CLIENT_ID: "frontend-main",
      },
    },
  ],
});
