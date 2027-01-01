import { defineConfig } from "@playwright/test";

// End-to-end tests: real browsers, a real server, several players in one game.
// The server and client run on their own ports so a dev session can keep running.
const SERVER_PORT = 3101;
const CLIENT_PORT = 5273;

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${CLIENT_PORT}`,
    viewport: { width: 520, height: 980 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // Locally, use the installed Chrome; CI installs Playwright's Chromium.
    channel: process.env.CI ? undefined : "chrome",
  },
  webServer: [
    {
      command: "npx tsx packages/server/src/index.ts",
      url: `http://localhost:${SERVER_PORT}/health`,
      env: {
        PORT: String(SERVER_PORT),
        REVEAL_MS: "1500",
        VOTE_MS: "20000",
        CLIENT_ORIGIN: `http://localhost:${CLIENT_PORT}`,
      },
      reuseExistingServer: false,
    },
    {
      command: `npx vite --port ${CLIENT_PORT} --strictPort`,
      cwd: "packages/client",
      url: `http://localhost:${CLIENT_PORT}`,
      env: { SIGNAL_LOST_SERVER: `http://localhost:${SERVER_PORT}` },
      reuseExistingServer: false,
    },
  ],
});
