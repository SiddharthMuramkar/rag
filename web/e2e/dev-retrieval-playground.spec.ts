/**
 * Maintainer Retrieval Playground (/dev/retrieval) E2E validation:
 * - Renders cleanly in offline maintainer dev mode at desktop (1440x900) and mobile (375x812)
 *   with zero horizontal overflow, zero uncaught console/page errors, and zero 5xx responses.
 * - Submitting a Class 1 accounting query ("operating leases ASC 842") renders retrieval
 *   diagnostics, grounded hits, and SQL call logs cleanly; empty, unfiltered, and weird queries
 *   fail gracefully without crashing.
 * - Unauthenticated and non-maintainer requests to /api/dev/retrieval* return 404 or 401 (never 200).
 */
import { execFileSync } from "node:child_process";
import path from "node:path";

import {
  assertNoHorizontalOverflow,
  expect,
  test,
  URLS,
  type Page,
} from "./fixtures";
import { fontsSettled } from "./helpers/layout";

const DESKTOP_VIEWPORT = { width: 1440, height: 900 } as const;
const MOBILE_VIEWPORT = { width: 375, height: 812 } as const;
const REPO_ROOT = path.resolve(__dirname, "../..");

const CLASS_1_TRACK_ID = "track.1_accounting";
const CLASS_1_LEASE_CONCEPT_ID = "concept.rd_and_lease_capitalization";
const CLASS_1_LEASE_QUERY = "operating leases ASC 842";
const WEIRD_QUERY = "!@#$%^&*()___nonexistent_zzzz_99999 <script>window.__xss=1</script> ' OR 1=1 --";

interface GateCheckResult {
  unauth_root: number;
  unauth_meta: number;
  unauth_logs: number;
  unauth_search: number;
  nonmaint_meta: number;
  nonmaint_logs: number;
  nonmaint_search: number;
  empty_allowlist_meta: number;
  spoofed_maint_meta: number;
}

function track5xxResponses(page: Page): string[] {
  const serverErrors: string[] = [];
  page.on("response", (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.request().method()} ${res.url()}`);
    }
  });
  return serverErrors;
}

async function openPlaygroundAndWaitReady(page: Page): Promise<void> {
  const response = await page.goto("/dev/retrieval");
  expect(response?.status(), "/dev/retrieval HTTP status").toBe(200);

  await expect(
    page.getByRole("heading", { level: 1, name: "Retrieval Playground" }),
  ).toBeVisible();

  // Wait until /api/bff/api/dev/retrieval/meta finishes hydrating adapter metadata.
  const adapters = page.locator('dl[aria-label="Active retrieval adapters"]');
  await expect(adapters).toBeVisible();
  const chunksValue = adapters.locator("dd").first();
  await expect(chunksValue).toHaveText(/^\d+$/);
  expect(Number(await chunksValue.textContent())).toBeGreaterThan(0);

  await expect(page.getByLabel("Query text")).toBeVisible();
  await expect(page.getByRole("button", { name: "Run retrieval" })).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: /Recent retrieval calls/i }),
  ).toBeVisible();
  await expect(
    page.locator('[role="alert"]', { hasText: /Metadata error/i }),
  ).toHaveCount(0);
}

test.describe("Retrieval Playground (/dev/retrieval)", () => {
  test("renders cleanly in offline maintainer mode at desktop (1440x900)", async ({ page }) => {
    const serverErrors = track5xxResponses(page);

    await page.setViewportSize(DESKTOP_VIEWPORT);
    await openPlaygroundAndWaitReady(page);
    await page.waitForLoadState("networkidle");
    await fontsSettled(page);
    await assertNoHorizontalOverflow(page, "/dev/retrieval desktop (1440x900)");

    expect(serverErrors, "zero 5xx responses on /dev/retrieval desktop").toEqual([]);
    // The `page` fixture also enforces zero uncaught page errors, console.error, React warnings,
    // and unexpected HTTP >= 400 responses on teardown.
  });

  test("renders cleanly in offline maintainer mode at mobile (375x812)", async ({ page }) => {
    const serverErrors = track5xxResponses(page);

    await page.setViewportSize(MOBILE_VIEWPORT);
    await openPlaygroundAndWaitReady(page);
    await page.waitForLoadState("networkidle");
    await fontsSettled(page);
    await assertNoHorizontalOverflow(page, "/dev/retrieval mobile (375x812)");

    expect(serverErrors, "zero 5xx responses on /dev/retrieval mobile").toEqual([]);
  });

  test("runs a Class 1 accounting query cleanly and handles empty/weird queries gracefully", async ({
    page,
  }) => {
    const serverErrors = track5xxResponses(page);
    await page.setViewportSize(DESKTOP_VIEWPORT);
    await openPlaygroundAndWaitReady(page);

    // Clear default scope, then scope to Track 1 (Accounting) and select the R&D & Operating Leases concept (difficulty 3).
    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await page.getByLabel("Track filter").selectOption(CLASS_1_TRACK_ID);

    const leaseConceptBtn = page.locator(`button[title="${CLASS_1_LEASE_CONCEPT_ID}"]`);
    await expect(leaseConceptBtn).toBeVisible();
    await leaseConceptBtn.click();
    await expect(leaseConceptBtn).toHaveAttribute("aria-pressed", "true");

    await page.getByLabel("Max difficulty").selectOption("3");
    await page.getByLabel("Query text").fill(CLASS_1_LEASE_QUERY);

    const searchResponsePromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/bff/api/dev/retrieval/search") &&
        res.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Run retrieval" }).click();
    const searchResponse = await searchResponsePromise;
    expect(searchResponse.status(), "Class 1 retrieval search HTTP status").toBe(200);

    const resultsSection = page.locator('section[aria-labelledby="results-heading"]');
    await expect(resultsSection).toBeVisible();
    await expect(
      resultsSection.getByRole("heading", { level: 2, name: /Returned hits \(\d+\)/i }),
    ).toBeVisible();
    await expect(resultsSection).toContainText(/candidates=\d+/);
    await expect(resultsSection).toContainText(/below_floor=\d+/);
    await expect(resultsSection).toContainText(/latency=\d+ms/);
    await expect(resultsSection).toContainText(CLASS_1_LEASE_CONCEPT_ID);

    const hitItems = resultsSection.locator("ol > li");
    const hitCount = await hitItems.count();
    if (hitCount > 0) {
      await expect(hitItems.first()).toContainText(/#1 · \d+\.\d{4}/);
    } else {
      await expect(resultsSection).toContainText(/No chunks cleared the relevance floor/i);
    }

    // SQL call log table records the submitted query.
    const logsSection = page.locator('section[aria-labelledby="logs-heading"]');
    await expect(logsSection).toContainText(CLASS_1_LEASE_QUERY);

    // 1) Whitespace-only / empty query fails gracefully with a client alert (no crash, no 5xx).
    const mainAlert = page.locator('#main-content [role="alert"]');
    await page.getByLabel("Query text").fill("   ");
    await page.getByRole("button", { name: "Run retrieval" }).click();
    await expect(mainAlert).toContainText(/Enter a query before running retrieval/i);

    // 2) Unfiltered search (zero selected concepts) fails gracefully with a client alert.
    await page.getByLabel("Query text").fill(CLASS_1_LEASE_QUERY);
    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await page.getByRole("button", { name: "Run retrieval" }).click();
    await expect(mainAlert).toContainText(/Select at least one concept filter/i);

    // 3) Weird / adversarial query returns 200 cleanly without crashing or executing scripts.
    await leaseConceptBtn.click();
    await expect(leaseConceptBtn).toHaveAttribute("aria-pressed", "true");
    await page.getByLabel("Query text").fill(WEIRD_QUERY);

    const weirdResponsePromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/bff/api/dev/retrieval/search") &&
        res.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Run retrieval" }).click();
    const weirdResponse = await weirdResponsePromise;
    expect(weirdResponse.status(), "weird query HTTP status").toBe(200);
    await expect(
      resultsSection.getByRole("heading", { level: 2, name: /Returned hits \(\d+\)/i }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => (window as unknown as { __xss?: unknown }).__xss),
      "script payload in query must never execute",
    ).toBeUndefined();

    // 4) Direct API request with invalid blank payload returns 422 (never 200 or 5xx).
    const badApiRes = await page.request.post(
      `${URLS.web}/api/bff/api/dev/retrieval/search`,
      { data: { text: "   ", concepts: [] } },
    );
    expect(badApiRes.status(), "blank API search payload must fail validation").toBe(422);

    expect(serverErrors, "zero 5xx responses during query scenarios").toEqual([]);
  });

  test("rejects unauthenticated and non-maintainer /api/dev/retrieval checks with 404/401 (never 200)", async ({
    request,
  }) => {
    // Direct unproxied /api/dev/retrieval paths on Next.js must never return 200.
    for (const url of [
      `${URLS.web}/api/dev/retrieval`,
      `${URLS.web}/api/dev/retrieval/meta`,
      `${URLS.web}/api/dev/retrieval/logs`,
      `${URLS.backend}/api/dev/retrieval`,
    ]) {
      const res = await request.get(url);
      expect([401, 404], `GET ${url} must return 401 or 404, got ${res.status()}`).toContain(
        res.status(),
      );
      expect(res.status()).not.toBe(200);
    }

    const postWebRes = await request.post(`${URLS.web}/api/dev/retrieval/search`, {
      data: { text: CLASS_1_LEASE_QUERY, concepts: [CLASS_1_LEASE_CONCEPT_ID] },
    });
    expect([401, 404], `POST /api/dev/retrieval/search on web`).toContain(postWebRes.status());

    // Verify FastAPI's live require_maintainer gate when offline bypass is disabled.
    const pythonCheck = [
      "import hmac, json, os, tempfile",
      "from pathlib import Path",
      "from fastapi.testclient import TestClient",
      "with tempfile.TemporaryDirectory() as td:",
      "    idx = Path(td) / 'empty.jsonl'",
      "    idx.write_text('', encoding='utf-8')",
      "    db_path = Path(td) / 'gate.sqlite3'",
      "    os.environ['RAGBOT_OFFLINE'] = ''",
      "    os.environ['VERCEL_ENV'] = ''",
      "    os.environ['RAGBOT_BFF_HMAC_SECRET'] = 'e2e-maintainer-gate-secret'",
      "    os.environ['RAGBOT_MAINTAINER_IDS'] = 'user_maintainer_only'",
      "    os.environ['DIVERSIFIED_SKIP_STARTUP_SEED'] = '1'",
      "    from api.app import create_app",
      "    client = TestClient(create_app(database_dsn=f'sqlite:///{db_path}', index_path=idx))",
      "    def sign(uid):",
      "        sig = hmac.digest(b'e2e-maintainer-gate-secret', uid.encode(), 'sha256').hex()",
      "        return {'x-learner-id': uid, 'x-learner-sig': sig}",
      "    payload = {'text': 'operating leases ASC 842', 'concepts': ['concept.rd_and_lease_capitalization']}",
      "    out = {",
      "        'unauth_root': client.get('/api/dev/retrieval').status_code,",
      "        'unauth_meta': client.get('/api/dev/retrieval/meta').status_code,",
      "        'unauth_logs': client.get('/api/dev/retrieval/logs').status_code,",
      "        'unauth_search': client.post('/api/dev/retrieval/search', json=payload).status_code,",
      "        'nonmaint_meta': client.get('/api/dev/retrieval/meta', headers=sign('user_ordinary_learner')).status_code,",
      "        'nonmaint_logs': client.get('/api/dev/retrieval/logs', headers=sign('user_ordinary_learner')).status_code,",
      "        'nonmaint_search': client.post('/api/dev/retrieval/search', headers=sign('user_ordinary_learner'), json=payload).status_code,",
      "        'spoofed_maint_meta': client.get('/api/dev/retrieval/meta', headers={'x-learner-id': 'user_maintainer_only', 'x-learner-sig': '0' * 64}).status_code,",
      "    }",
      "    os.environ['RAGBOT_MAINTAINER_IDS'] = ''",
      "    out['empty_allowlist_meta'] = client.get('/api/dev/retrieval/meta', headers=sign('user_maintainer_only')).status_code",
      "    print(json.dumps(out))",
    ].join("\n");

    const stdout = execFileSync("uv", ["run", "python", "-c", pythonCheck], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      timeout: 30_000,
    });
    const gate = JSON.parse(stdout.trim()) as GateCheckResult;

    for (const [caseName, status] of Object.entries(gate)) {
      expect(
        [401, 404],
        `Auth-enforced ${caseName} must return 401 or 404, got ${status}`,
      ).toContain(status);
      expect(status, `Auth-enforced ${caseName} must never return 200`).not.toBe(200);
    }

    expect(gate.unauth_meta).toBe(401);
    expect(gate.unauth_logs).toBe(401);
    expect(gate.unauth_search).toBe(401);
    expect(gate.spoofed_maint_meta).toBe(401);
    expect(gate.nonmaint_meta).toBe(404);
    expect(gate.nonmaint_logs).toBe(404);
    expect(gate.nonmaint_search).toBe(404);
    expect(gate.empty_allowlist_meta).toBe(404);
  });
});
