import { defineConfig, devices } from "@playwright/test";

const useProdServer = Boolean(process.env.CI);
const customChromium = process.env.PLAYWRIGHT_CHROMIUM_PATH;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "on-first-retry",
    ...(customChromium
      ? { launchOptions: { executablePath: customChromium } }
      : {}),
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: useProdServer
      ? "node ./node_modules/next/dist/bin/next start --port 3000"
      : "node ./node_modules/next/dist/bin/next dev --port 3000",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
    env: {
      ...process.env,
      NEXT_PUBLIC_DATA_SOURCE:
        process.env.NEXT_PUBLIC_DATA_SOURCE ?? "snapshot",
    },
  },
});
