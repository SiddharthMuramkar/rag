/**
 * Harness smoke: proves the three real servers (offline backend, signed-out web, signed-in web)
 * are up and wired together across the restored public and learner routes.
 */
import {
  expect,
  firstLessonIds,
  lessonPath,
  resetLearner,
  test,
  URLS,
} from "./fixtures";

const TRACK_COUNT = 7;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

test.describe("e2e harness smoke", () => {
  test("offline backend is healthy and seeded", async ({ request }) => {
    const res = await request.get(`${URLS.backend}/health`);
    expect(res.status()).toBe(200);
    const body: unknown = await res.json();
    expect(body).toMatchObject({ status: "ok", dialect: "sqlite", tracks: TRACK_COUNT });
  });

  test("signed-out public storefront routes render with clean diagnostics", async ({ page }) => {
    for (const path of ["/", "/curriculum", "/how-it-works"]) {
      const res = await page.goto(path);
      expect(res?.status(), `${path} status`).toBe(200);
      await expect(page.locator("h1").first()).toBeVisible();
      await page.waitForLoadState("networkidle");
    }
    // The `page` fixture asserts clean diagnostics when the test ends.
  });

  test("signed-in BFF serves the curriculum", async ({ signedInPage }) => {
    const res = await signedInPage.request.get(`${URLS.signedIn}/api/bff/api/curriculum`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"] ?? "").toContain("application/json");
    const body: unknown = await res.json();
    if (!isRecord(body) || !Array.isArray(body.tracks)) {
      throw new Error(`Curriculum payload has no tracks array: ${JSON.stringify(body).slice(0, 300)}`);
    }
    expect(body.tracks).toHaveLength(TRACK_COUNT);
  });

  test("signed-in journey, first lesson, and beta valuator render without page errors", async ({
    signedInPage,
    signedInDiagnostics,
  }) => {
    const [firstLesson] = firstLessonIds(1);
    for (const path of ["/learn", lessonPath(firstLesson), "/learn/beta"]) {
      const res = await signedInPage.goto(path);
      expect(res?.status(), `${path} status`).toBe(200);
      await expect(signedInPage.locator("body")).not.toBeEmpty();
      await signedInPage.waitForLoadState("networkidle");
    }
    expect(signedInDiagnostics.pageErrors).toEqual([]);
  });

  test("resetLearner wipes learner rows in the e2e database", async ({ signedInPage }) => {
    resetLearner();
    const put = await signedInPage.request.put(
      `${URLS.signedIn}/api/bff/api/curriculum/preferences`,
      { data: { unlock_all: true } },
    );
    expect(put.status()).toBe(200);

    const { deleted } = resetLearner();
    expect(deleted.users).toBeGreaterThanOrEqual(1);
    expect(deleted.user_preferences).toBeGreaterThanOrEqual(1);
    expect(resetLearner().deleted.users).toBe(0);

    const after = await signedInPage.request.get(`${URLS.signedIn}/api/bff/api/curriculum`);
    expect(after.status()).toBe(200);
    const body: unknown = await after.json();
    expect(isRecord(body) && body.unlock_all).toBe(false);
  });
});
