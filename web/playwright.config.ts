import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

import { ensureDatabasePath, publishUrls, resolvePorts, urlsFor } from "./e2e/support/env";

// Offline end-to-end suite. One prebuilt `.next` serves two `next start` servers:
//   web        (PLAYWRIGHT_WEB_PORT, default 13000): signed-out offline mode.
//   signed-in  (PLAYWRIGHT_SIGNED_IN_PORT, default 13001): offline mock user (RAGBOT_OFFLINE_MOCK_USER=1).
// Both reach one offline FastAPI backend (PLAYWRIGHT_BACKEND_PORT, default 18000) whose SQLite file
// lives in a temp dir made for this run. Every provider key is blanked, so nothing reaches
// LithosAI, OpenAI, Anthropic, Pinecone, WorkOS, or Logfire.
// Build first: `pnpm --dir web build`, then `pnpm --dir web test:e2e`.

const WEB_DIR = __dirname;
const REPO_ROOT = path.resolve(__dirname, "..");
const BUILD_ID = path.join(WEB_DIR, ".next", "BUILD_ID");

if (!existsSync(BUILD_ID)) {
  throw new Error(
    `No production build: ${BUILD_ID} is missing. Run "pnpm --dir web build" first; the e2e suite never builds on its own.`,
  );
}

// The offline backend retrieves lesson passages from a local JSONL index (retrieval/adapters/factory.py).
// Fail before any server boots, with the command that builds it.
const DEFAULT_INDEX_PATH = path.join(REPO_ROOT, "data", "pipeline", "05_index.jsonl");
const INDEX_FROM_ENV = process.env.DIVERSIFIED_INDEX_PATH?.trim();
const INDEX_PATH = INDEX_FROM_ENV ? path.resolve(REPO_ROOT, INDEX_FROM_ENV) : DEFAULT_INDEX_PATH;

if (!existsSync(INDEX_PATH)) {
  throw new Error(
    INDEX_FROM_ENV
      ? `DIVERSIFIED_INDEX_PATH points at ${INDEX_PATH}, which does not exist. Point it at a built index, or unset it and build the default one from the repo root with "uv run python -m retrieval.cli ingest".`
      : `Retrieval index missing: ${INDEX_PATH}. Build it from the repo root with "uv run python -m retrieval.cli ingest", or set DIVERSIFIED_INDEX_PATH to an existing index file.`,
  );
}

const PORTS = resolvePorts();
const URLS = urlsFor(PORTS);
publishUrls(URLS);
const DATABASE_PATH = ensureDatabasePath();
const REUSE_SERVERS = process.env.PLAYWRIGHT_REUSE_SERVERS === "1";
const IS_CI = Boolean(process.env.CI);

/** Provider/auth credentials, blanked for every server whatever the shell or .env files hold. */
const NO_KEYS: Record<string, string> = {
  LITHOSAI_API_KEY: "",
  LITHOSAI_BASE_URL: "",
  AI_GATEWAY_API_KEY: "",
  VERCEL_AI_GATEWAY_API_KEY: "",
  VERCEL_OIDC_TOKEN: "",
  VERCEL_ENV: "",
  RAGBOT_PROVIDER: "",
  RAGBOT_MAINTAINER_IDS: "",
  PINECONE_API_KEY: "",
  OPENAI_API_KEY: "",
  ANTHROPIC_API_KEY: "",
  LOGFIRE_TOKEN: "",
  LOGFIRE_API_KEY: "",
  WORKOS_CLIENT_ID: "",
  WORKOS_COOKIE_PASSWORD: "",
  WORKOS_API_KEY: "",
  NEXT_PUBLIC_WORKOS_REDIRECT_URI: "",
  RAGBOT_BFF_HMAC_SECRET: "",
};

function webServer(name: string, port: number, mockUser: "" | "1") {
  return {
    name,
    command: `pnpm exec next start --hostname 127.0.0.1 --port ${port}`,
    cwd: WEB_DIR,
    // /api/health proxies backend /health, so "ready" means web + backend are wired together.
    url: `http://127.0.0.1:${port}/api/health`,
    reuseExistingServer: REUSE_SERVERS,
    timeout: 120_000,
    stdout: "ignore" as const,
    stderr: "pipe" as const,
    env: {
      ...NO_KEYS,
      RAGBOT_OFFLINE: "1",
      RAGBOT_OFFLINE_MOCK_USER: mockUser,
      RAGBOT_API_URL: URLS.backend,
    },
  };
}

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: IS_CI ? 1 : 0,
  forbidOnly: IS_CI,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  outputDir: "test-results",
  reporter: IS_CI
    ? [["list"], ["html", { open: "never" }], ["junit", { outputFile: "test-results/e2e-junit.xml" }]]
    : [["list"]],
  use: {
    baseURL: URLS.web,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: [
    {
      name: "backend",
      command: `uv run python -m uvicorn app:app --host 127.0.0.1 --port ${PORTS.backend}`,
      cwd: REPO_ROOT,
      url: `${URLS.backend}/health`,
      reuseExistingServer: REUSE_SERVERS,
      timeout: 180_000,
      stdout: "ignore",
      stderr: "pipe",
      env: {
        ...NO_KEYS,
        RAGBOT_OFFLINE: "1",
        LOGFIRE_IGNORE_NO_CONFIG: "1",
        DATABASE_URL: `sqlite:///${DATABASE_PATH}`,
        // Absolute, so the backend reads the index checked above whatever its cwd.
        DIVERSIFIED_INDEX_PATH: INDEX_PATH,
        PYTHONUNBUFFERED: "1",
      },
    },
    webServer("web", PORTS.web, ""),
    webServer("web-signed-in", PORTS.signedIn, "1"),
  ],
});
