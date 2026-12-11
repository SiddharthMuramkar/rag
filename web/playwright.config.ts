import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

// Offline end-to-end suite (SPEC M8; v2 SPEC V2-M8): the browser drives the Next.js production server, which
// relays to the FastAPI backend in offline mode (deterministic models, the committed corpus, no provider keys)
// with a SQLite progress store made for the run. Nothing here reaches LithosAI, Pinecone, WorkOS or Logfire.
// Build first (`pnpm --dir web build`), then `pnpm --dir web test:e2e`.

const BACKEND_PORT = Number(process.env.PLAYWRIGHT_BACKEND_PORT ?? 8000);
const WEB_PORT = Number(process.env.PLAYWRIGHT_WEB_PORT ?? 3000);
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;

/**
 * The backend's progress store (RAGBOT_STATE_DB): a SQLite file in a temp directory made for this run and removed
 * when it ends, so the suite can prove that mastery and Unlock All come back from the store after a reload.
 * Playwright loads this file in its workers too; they find the path in PLAYWRIGHT_STATE_DB and make nothing.
 * Set PLAYWRIGHT_STATE_DB yourself to keep the file (the suite resets its learner before it starts).
 */
function stateDbPath(): string {
  const chosen = process.env.PLAYWRIGHT_STATE_DB;
  if (chosen) return chosen;
  const directory = mkdtempSync(path.join(tmpdir(), "ragbot-e2e-"));
  process.on("exit", () => rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, "state.sqlite");
  process.env.PLAYWRIGHT_STATE_DB = file;
  return file;
}

const STATE_DB = stateDbPath();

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
      // The offline FastAPI backend, run from the repo root, keeping learner progress in the run's SQLite file.
      command: `uv run ragbot serve --host 127.0.0.1 --port ${BACKEND_PORT}`,
      cwd: "..",
      env: {
        ...NO_KEYS,
        RAGBOT_OFFLINE: "1",
        LOGFIRE_IGNORE_NO_CONFIG: "1",
        RAGBOT_STATE_DB: STATE_DB,
        DATABASE_URL: "",
        RAGBOT_BFF_HMAC_SECRET: "",
      },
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
