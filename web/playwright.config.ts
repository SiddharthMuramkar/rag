import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

// Offline end-to-end suite (SPEC M8; v2 SPEC V2-M8; Liquid Glass Redesign):
// The browser drives two lightweight Next.js production servers sharing the same prebuilt `.next`
// artifact and the same offline FastAPI backend (deterministic models, committed corpus, temp SQLite
// progress store, emptied provider keys). Server 1 (port 3000) exercises signed-out/offline mode;
// Server 2 (port 3001) enables the strictly offline-only mock user hook (`RAGBOT_OFFLINE_MOCK_USER=1`)
// so E2E verifies signed-in quiet 30px avatar chrome and `/login` 307 redirect in real Chromium.
// Nothing here reaches LithosAI, Pinecone, WorkOS, or Logfire.
// Build first (`pnpm --dir web build`), then `pnpm --dir web test:e2e`.

const BACKEND_PORT = Number(process.env.PLAYWRIGHT_BACKEND_PORT ?? 8000);
const WEB_PORT = Number(process.env.PLAYWRIGHT_WEB_PORT ?? 3000);
const SIGNED_IN_PORT = Number(process.env.PLAYWRIGHT_SIGNED_IN_PORT ?? 3001);

export const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
export const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;
export const SIGNED_IN_URL = `http://127.0.0.1:${SIGNED_IN_PORT}`;

// Propagate resolved server URLs into worker processes for specs and shared fixtures.
process.env.PLAYWRIGHT_BACKEND_URL ??= BACKEND_URL;
process.env.PLAYWRIGHT_WEB_URL ??= WEB_URL;
process.env.PLAYWRIGHT_SIGNED_IN_URL ??= SIGNED_IN_URL;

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

/** The provider credentials, emptied for every server whatever the shell exports. */
const NO_KEYS = {
  LITHOSAI_API_KEY: "",
  AI_GATEWAY_API_KEY: "",
  VERCEL_AI_GATEWAY_API_KEY: "",
  VERCEL_OIDC_TOKEN: "",
  RAGBOT_PROVIDER: "",
  RAGBOT_PARALLEL_WIDGETS: "",
  PINECONE_API_KEY: "",
  LOGFIRE_TOKEN: "",
  LOGFIRE_API_KEY: "",
  WORKOS_CLIENT_ID: "",
  WORKOS_COOKIE_PASSWORD: "",
  WORKOS_API_KEY: "",
  NEXT_PUBLIC_WORKOS_REDIRECT_URI: "",
  DATABASE_URL: "",
  RAGBOT_BFF_HMAC_SECRET: "",
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: process.env.CI
    ? [
        ["list"],
        ["html", { open: "never" }],
        ["junit", { outputFile: "test-results/e2e-junit.xml" }],
      ]
    : "list",
  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    acceptDownloads: true,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: [
    {
      // Offline FastAPI backend run from the repo root with temp SQLite state DB.
      command: `uv run ragbot serve --host 127.0.0.1 --port ${BACKEND_PORT}`,
      cwd: "..",
      env: {
        ...NO_KEYS,
        RAGBOT_OFFLINE: "1",
        LOGFIRE_IGNORE_NO_CONFIG: "1",
        RAGBOT_STATE_DB: STATE_DB,
      },
      url: `${BACKEND_URL}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      // Primary Next.js production server (signed-out / standard offline mode).
      command: `pnpm start --port ${WEB_PORT}`,
      env: {
        ...NO_KEYS,
        RAGBOT_OFFLINE: "1",
        RAGBOT_OFFLINE_MOCK_USER: "",
        RAGBOT_API_URL: BACKEND_URL,
      },
      url: WEB_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      // Second lightweight Next.js production server reusing the same `.next` build and backend
      // with offline-only mock signed-in user enabled for quiet-chrome & `/login` redirect verification.
      command: `pnpm start --port ${SIGNED_IN_PORT}`,
      env: {
        ...NO_KEYS,
        RAGBOT_OFFLINE: "1",
        RAGBOT_OFFLINE_MOCK_USER: "1",
        RAGBOT_API_URL: BACKEND_URL,
      },
      url: SIGNED_IN_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      stdout: "ignore",
      stderr: "pipe",
    },
  ],
});
