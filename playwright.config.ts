import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.CODETOK_E2E_PORT || 4173);
const baseURL = `http://127.0.0.1:${PORT}`;
// Firefox is the default because it runs in the restricted containers we use
// for development (headless Chromium needs /dev/shm). Set
// CODETOK_E2E_BROWSER=chromium to run the same suite on Chromium elsewhere.
const browserName =
  process.env.CODETOK_E2E_BROWSER === "chromium" ? "chromium" : "firefox";

if (browserName === "firefox") {
  process.env.MOZ_DISABLE_CONTENT_SANDBOX ??= "1";
  process.env.MOZ_DISABLE_GPU_SANDBOX ??= "1";
}

const desktopUse =
  browserName === "firefox"
    ? {
        ...devices["Desktop Firefox"],
        firefoxUserPrefs: {
          "security.sandbox.content.level": 0,
          "gfx.webrender.software": true,
        },
      }
    : { ...devices["Desktop Chrome"] };

const mobileUse = {
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  hasTouch: true,
  userAgent:
    browserName === "firefox"
      ? "Mozilla/5.0 (Android 15; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0"
      : "Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
};

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Keep one worker: Firefox under the development container is noticeably
  // more stable when only one browser is competing for CPU at a time.
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "zh-CN",
    serviceWorkers: "block",
    reducedMotion: "reduce",
    colorScheme: "dark",
  },
  projects: [
    {
      name: "desktop",
      use: { ...desktopUse, browserName },
    },
    {
      name: "mobile",
      use: { ...mobileUse, browserName },
    },
  ],
  webServer: {
    command: `npm run build && npx --yes serve@14 out -l ${PORT} --no-clipboard`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
