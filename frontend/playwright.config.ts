import { defineConfig, devices } from "@playwright/test";

// Por defecto, global-setup levanta un contenedor aislado (compose.e2e.yaml).
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:8001";

export default defineConfig({
  testDir: "./tests",
  globalSetup: "./tests/global-setup.ts",
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
