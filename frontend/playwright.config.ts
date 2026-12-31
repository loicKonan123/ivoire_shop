import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.APP_ORIGIN ?? "http://127.0.0.1:3000";
const publication = /(admin|iconnect)\.spec\.ts/;

if (
  !/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL) ||
  process.env.APP_ENV !== "local" ||
  !process.env.DATABASE_URL?.endsWith("_e2e_test") ||
  !process.env.REDIS_URL?.endsWith("/2")
) {
  throw new Error("Playwright exige APP_ENV=local, une base dédiée *_e2e_test et Redis /2.");
}

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  use: { baseURL, channel: process.env.PLAYWRIGHT_CHANNEL, trace: "retain-on-failure" },
  webServer: {
    command: "npm start",
    env: { HOSTNAME: "127.0.0.1", PORT: new URL(baseURL).port },
    url: baseURL,
    reuseExistingServer: false,
  },
  projects: [
    { name: "desktop", use: devices["Desktop Chrome"], testIgnore: publication },
    { name: "mobile", use: devices["Pixel 7"], testIgnore: publication },
    {
      name: "iConnect",
      use: devices["Pixel 7"],
      testMatch: publication,
      // Run only after all checks of the initially empty public directory.
      dependencies: ["desktop", "mobile"],
    },
  ],
});
