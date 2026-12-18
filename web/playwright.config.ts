import { defineConfig, devices } from "@playwright/test";

const useProdServer = Boolean(process.env.CI);
const customChromium = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const pwPort = process.env.PLAYWRIGHT_PORT ?? "3000";
const apiPort = process.env.PLAYWRIGHT_API_PORT ?? "3001";
const runApiProject = Boolean(process.env.PLAYWRIGHT_WITH_API);

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${pwPort}`,
    trace: "on-first-retry",
    ...(customChromium
      ? { launchOptions: { executablePath: customChromium } }
      : {}),
  },
  projects: [
    {
      name: "chromium",
      testIgnore: /api-mocked\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
    ...(runApiProject
      ? [
          {
            name: "api-mocked",
            testMatch: /api-mocked\.spec\.ts/,
            use: {
              ...devices["Desktop Chrome"],
              baseURL: `http://127.0.0.1:${apiPort}`,
            },
          },
        ]
      : []),
  ],
  webServer: [
    {
      command: useProdServer
        ? `node ./node_modules/next/dist/bin/next start --port ${pwPort}`
        : `node ./node_modules/next/dist/bin/next dev --port ${pwPort}`,
      url: `http://127.0.0.1:${pwPort}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
      env: {
        ...process.env,
        NEXT_DIST_DIR: ".next",
        NEXT_PUBLIC_DATA_SOURCE:
          process.env.NEXT_PUBLIC_DATA_SOURCE ?? "snapshot",
      },
    },
    ...(runApiProject
      ? [
          {
            command: `node ./node_modules/next/dist/bin/next start --port ${apiPort}`,
            url: `http://127.0.0.1:${apiPort}`,
            reuseExistingServer: !process.env.CI,
            timeout: 120000,
            env: {
              ...process.env,
              NEXT_DIST_DIR: ".next-api",
              NEXT_PUBLIC_DATA_SOURCE: "api",
            },
          },
        ]
      : []),
  ],
});
