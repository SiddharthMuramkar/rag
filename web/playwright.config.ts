import { defineConfig, devices } from "@playwright/test";

// Offline end-to-end suite (SPEC M8): the browser drives the Next.js production server, which relays to the
// FastAPI backend in offline mode (deterministic models, the committed corpus, no provider keys). Nothing here
// reaches LithosAI, Pinecone or Logfire. Build first (`pnpm --dir web build`), then `pnpm --dir web test:e2e`.

const BACKEND_PORT = Number(process.env.PLAYWRIGHT_BACKEND_PORT ?? 8000);
const WEB_PORT = Number(process.env.PLAYWRIGHT_WEB_PORT ?? 3000);
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;

/** The provider credentials, emptied for both servers whatever the shell exports. */
const NO_KEYS = {
  LITHOSAI_API_KEY: "",
  PINECONE_API_KEY: "",
  LOGFIRE_TOKEN: "",
  LOGFIRE_API_KEY: "",
  WORKOS_CLIENT_ID: "",
  WORKOS_COOKIE_PASSWORD: "",
  WORKOS_API_KEY: "",
  NEXT_PUBLIC_WORKOS_REDIRECT_URI: "",
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    acceptDownloads: true,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: [
    {
      // The offline FastAPI backend, run from the repo root.
      command: `uv run ragbot serve --host 127.0.0.1 --port ${BACKEND_PORT}`,
      cwd: "..",
      env: { ...NO_KEYS, RAGBOT_OFFLINE: "1", LOGFIRE_IGNORE_NO_CONFIG: "1" },
      url: `${BACKEND_URL}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      // The Next.js production server; its BFF (/api/rag/*) relays to the backend above.
      command: `pnpm start --port ${WEB_PORT}`,
      env: { ...NO_KEYS, RAGBOT_OFFLINE: "1", RAGBOT_API_URL: BACKEND_URL },
      url: WEB_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      stdout: "ignore",
      stderr: "pipe",
    },
  ],
});
