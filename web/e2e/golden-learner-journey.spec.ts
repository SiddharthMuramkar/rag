/**
 * Golden learner journey (port of the old golden-learner-journey intent onto the rebuilt UI):
 * Home Continue learning -> Lessons home -> lesson 1 and 2 finished step by step -> the first lesson
 * that ends with a short test -> a failed test with review links -> a retake that passes ->
 * Lessons home shows Done / Up next -> plain progress labels -> History and Sign out from the
 * Account menu. One signed-in browser context runs the whole journey in order.
 *
 * With cacheComponents, Next keeps recently left routes in the DOM, hidden, so test-id lookups
 * are filtered to visible elements.
 */

import {
  assertCleanDiagnostics,
  assessmentIdFromUrl,
  attachPageDiagnostics,
  completeTest,
  expect,
  fetchLessonState,
  lessonPath,
  orderedLessons,
  passEveryStep,
  resetLearner,
  test,
  URLS,
  VIEWPORTS,
  type BrowserContext,
  type ContentLesson,
  type Locator,
  type Page,
  type PageDiagnostics,
} from "./fixtures";

const LESSONS = orderedLessons();
const [LESSON_1, LESSON_2] = LESSONS;
const TEST_INDEX = LESSONS.findIndex((lesson) => lesson.hasTest);
const TEST_LESSON = LESSONS[TEST_INDEX];
const AFTER_TEST = LESSONS[TEST_INDEX + 1];
const CLASS_1_TOTAL = LESSONS.filter((lesson) => lesson.trackId === LESSON_1.trackId).length;
/** Internal ids (concept.x, beat.x, session.x, obj.x, item.x) must never reach the learner. */
const RAW_ID_RE = /\b(?:concept|obj|item|beat|session|track)\.[a-z0-9_]/i;

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function lessonUrl(lesson: ContentLesson): RegExp {
  return new RegExp(`${escapeRegex(lessonPath(lesson.sessionId))}$`);
}

/** The row whose own title (its first text) is this lesson's; locked rows also name the previous lesson. */
function lessonRow(page: Page, lesson: ContentLesson): Locator {
  const after = "Ends with a short test|Opens after|This lesson isn|Finish your short test|Done|Up next|Locked";
  return page
    .getByTestId("lesson-row")
    .filter({ visible: true })
    .filter({ hasText: new RegExp(`^\\s*${escapeRegex(lesson.title)}\\s*(?:${after})`) });
}

function readinessCard(page: Page): Locator {
  return page.getByTestId("readiness-card").filter({ visible: true });
}

async function openAccountMenu(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "Account", exact: true }).click();
  const menu = page.getByRole("menu", { name: "Account" });
  await expect(menu).toBeVisible();
  return menu;
}

test.describe.configure({ mode: "serial" });

test.describe("golden learner journey", () => {
  let context: BrowserContext;
  let page: Page;
  let diagnostics: PageDiagnostics;

  test.beforeAll(async ({ browser }) => {
    if (!LESSON_1 || !LESSON_2 || !TEST_LESSON || !AFTER_TEST || TEST_INDEX < 2) {
      throw new Error("Content must hold two lessons, then a lesson with a short test, then one more.");
    }
    resetLearner();
    context = await browser.newContext({ baseURL: URLS.signedIn, viewport: VIEWPORTS.desktop });
    page = await context.newPage();
    diagnostics = attachPageDiagnostics(page);
  });

  test.afterEach(() => {
    assertCleanDiagnostics(diagnostics, "golden journey page");
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("home sends a signed-in learner to Lessons, which starts lesson 1", async () => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole("banner").getByRole("link", { name: "Continue learning", exact: true }).click();
    await expect(page).toHaveURL(/\/learn$/);
    const resume = page.getByTestId("resume-card").filter({ visible: true });
    await expect(resume).toHaveAttribute("data-kind", "first");
    await expect(resume.getByRole("heading", { name: "Start your first lesson" })).toBeVisible();
    await expect(lessonRow(page, LESSON_1)).toHaveAttribute("data-status", "next");
    await expect(lessonRow(page, LESSON_1).getByText("Up next", { exact: true })).toBeVisible();
    await expect(lessonRow(page, LESSON_2)).toHaveAttribute("data-status", "locked");
    await resume.getByRole("link", { name: "Start", exact: true }).click();
    await expect(page).toHaveURL(lessonUrl(LESSON_1));
  });

  test("finishing lesson 1 step by step opens lesson 2", async () => {
    await passEveryStep(page, LESSON_1.sessionId);
    const card = readinessCard(page);
    await expect(card.getByRole("heading", { name: "Lesson finished" })).toBeVisible();
    const next = card.getByTestId("next-lesson-link");
    await expect(next).toHaveText(`Next lesson: ${LESSON_2.title}`);
    await next.click();
    await expect(page).toHaveURL(lessonUrl(LESSON_2));
  });

  test("finishing lesson 2 leaves the first tested lesson up next", async () => {
    await passEveryStep(page, LESSON_2.sessionId);
    await expect(readinessCard(page).getByRole("heading", { name: "Lesson finished" })).toBeVisible();

    await page.goto("/learn");
    const resume = page.getByTestId("resume-card").filter({ visible: true });
    await expect(resume).toHaveAttribute("data-kind", "continue");
    await expect(resume.getByRole("heading", { name: "Continue where you left off" })).toBeVisible();
    await expect(lessonRow(page, LESSON_1)).toHaveAttribute("data-status", "done");
    await expect(lessonRow(page, LESSON_2)).toHaveAttribute("data-status", "done");
    await expect(lessonRow(page, TEST_LESSON)).toHaveAttribute("data-status", "next");
    await resume.getByRole("link", { name: "Continue", exact: true }).click();
    await expect(page).toHaveURL(lessonUrl(TEST_LESSON));
  });

  test("passing every step of the tested lesson offers the short test", async () => {
    await passEveryStep(page, TEST_LESSON.sessionId);
    const card = readinessCard(page);
    await expect(card.getByRole("heading", { name: "You're ready for a short test" })).toBeVisible();
    await card.getByRole("button", { name: "Take the test", exact: true }).click();
    await expect(page).toHaveURL(/\/test\/[^/?#]+$/);
    await expect(
      page.getByRole("heading", { name: `Short test · ${TEST_LESSON.title}`, exact: true, level: 1 }),
    ).toBeVisible();
  });

  test("wrong answers end in Not yet with links back to lesson steps", async () => {
    const assessmentId = assessmentIdFromUrl(page.url());
    await completeTest(page, page.request, assessmentId, "wrong");

    const result = page.getByTestId("test-result").filter({ visible: true });
    await expect(result.getByRole("heading", { name: "Not yet. Review these, then try again" })).toBeVisible();
    await expect(result.getByRole("heading", { name: "You passed" })).toHaveCount(0);

    const reviewLinks = result.getByRole("list", { name: "Not yet. Review these, then try again" }).getByRole("link");
    await expect(reviewLinks.first()).toBeVisible();
    const hrefs = await reviewLinks.evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
    const stepHrefs = hrefs.filter((href) => href.includes("?beat="));
    expect(stepHrefs.length, `review links point at lesson steps: ${hrefs.join(", ")}`).toBeGreaterThan(0);

    const lessonState = await fetchLessonState(page.request, TEST_LESSON.sessionId);
    const beatIds = new Set(lessonState.lesson.beats.map((beat) => beat.beat_id));
    for (const href of stepHrefs) {
      const url = new URL(href, URLS.signedIn);
      expect(url.pathname, "review link opens the tested lesson").toBe(lessonPath(TEST_LESSON.sessionId));
      expect(beatIds.has(url.searchParams.get("beat") ?? ""), `${href} names a real step`).toBe(true);
    }
    await expect(result.getByRole("link", { name: "Review this step" }).first()).toBeVisible();
    const skills = result.getByRole("region", { name: "Skills checked" });
    await expect(skills.getByRole("heading", { name: "Skills checked", level: 3 })).toBeVisible();
    await expect(skills.getByRole("listitem").first()).toContainText(/^\s*✗\s*Not yet: \S/);
  });

  test("a retake with right answers passes and opens the next lesson", async () => {
    const failedId = assessmentIdFromUrl(page.url());
    await page.getByRole("button", { name: "Take the test again", exact: true }).click();
    await expect(page).not.toHaveURL(new RegExp(`/test/${escapeRegex(encodeURIComponent(failedId))}$`));
    await expect(page).toHaveURL(/\/test\/[^/?#]+$/);
    const retakeId = assessmentIdFromUrl(page.url());

    await completeTest(page, page.request, retakeId, "correct");
    const result = page.getByTestId("test-result").filter({ visible: true });
    await expect(result.getByRole("heading", { name: "You passed" })).toBeVisible();
    await expect(result.getByText("Nice work. You showed you understand this lesson.")).toBeVisible();
    await expect(result.getByRole("button", { name: "Take the test again" })).toHaveCount(0);
    const next = result.getByRole("link", { name: `Next lesson: ${AFTER_TEST.title}` });
    await expect(next).toHaveAttribute("href", lessonPath(AFTER_TEST.sessionId));
  });

  test("Lessons home shows the tested lesson Done and the next one Up next, also after a reload", async ({
    browser,
  }) => {
    await page.goto("/learn");
    const tested = lessonRow(page, TEST_LESSON);
    await expect(tested).toHaveAttribute("data-status", "done");
    await expect(tested.getByText("Done", { exact: true })).toBeVisible();
    const upNext = lessonRow(page, AFTER_TEST);
    await expect(upNext).toHaveAttribute("data-status", "next");
    await expect(upNext.getByText("Up next", { exact: true })).toBeVisible();

    const fresh = await browser.newContext({ baseURL: URLS.signedIn, viewport: VIEWPORTS.desktop });
    try {
      const freshPage = await fresh.newPage();
      const freshDiagnostics = attachPageDiagnostics(freshPage);
      await freshPage.goto("/learn");
      await expect(lessonRow(freshPage, TEST_LESSON)).toHaveAttribute("data-status", "done");
      await expect(lessonRow(freshPage, AFTER_TEST)).toHaveAttribute("data-status", "next");
      assertCleanDiagnostics(freshDiagnostics, "fresh context /learn");
    } finally {
      await fresh.close();
    }
  });

  test("Your progress uses plain labels", async () => {
    await page.goto("/progress");
    await expect(page.getByRole("heading", { name: "Your progress", level: 1 })).toBeVisible();
    const class1 = page.getByRole("progressbar", { name: /^Class 1 · / });
    await expect(class1).toHaveAttribute("aria-valuetext", `3 of ${CLASS_1_TOTAL} lessons done`);
    const know = page.getByTestId("progress-know").filter({ visible: true });
    await expect(know.getByRole("heading", { name: "What you know" })).toBeVisible();
    await expect(know.getByText(/^(Not started|New|Practising|Mastered)$/).first()).toBeVisible();
    const text = await page.getByRole("main").innerText();
    expect(text, "no internal ids on the progress page").not.toMatch(RAW_ID_RE);
    expect(text, "no raw level codes").not.toMatch(/\b(unseen|introduced)\b/);
  });

  test("History opens from the Account menu", async () => {
    const menu = await openAccountMenu(page);
    await menu.getByRole("menuitem", { name: "History" }).click();
    await expect(page).toHaveURL(/\/history$/);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { name: "History", level: 1 })).toBeVisible();
    // A signed-in learner sees their history, never the signed-out prompt.
    await expect(main.getByText("These results are from the earlier version of the course.")).toBeVisible();
    await expect(main.getByRole("link", { name: "Your progress", exact: true })).toHaveAttribute("href", "/progress");
    await expect(main.getByText("Sign in to see your history.")).toHaveCount(0);
  });

  test("Account menu Home and app header logo reach /, while lesson header stays ‹ Lessons -> /learn", async () => {
    const menu = await openAccountMenu(page);
    await menu.getByRole("menuitem", { name: "Home", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.getByRole("banner").getByRole("link", { name: "Continue learning", exact: true }).click();
    await expect(page).toHaveURL(/\/learn$/);
    const appHeader = page.locator('header[data-variant="app"]').filter({ visible: true });
    await expect(appHeader).toBeVisible();
    await appHeader.getByRole("link", { name: "Diversified home", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto(lessonPath(LESSON_1.sessionId));
    const lessonHeader = page.locator('header[data-variant="lesson"]').filter({ visible: true });
    await expect(lessonHeader).toBeVisible();
    const backLink = lessonHeader.getByRole("link", { name: "Lessons", exact: true });
    await expect(backLink).toHaveAttribute("href", "/learn");
    await expect(lessonHeader.getByRole("link", { name: "Home", exact: true })).toHaveCount(0);
    await expect(lessonHeader.getByRole("link", { name: "How it works", exact: true })).toHaveCount(0);
    await backLink.click();
    await expect(page).toHaveURL(/\/learn$/);
  });

  test("Sign out from the Account menu returns to the landing page", async () => {
    const menu = await openAccountMenu(page);
    await menu.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page.getByRole("link", { name: "Sign in", exact: true }).first()).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`^${escapeRegex(URLS.signedIn)}/?$`));
    await page.reload();
    await expect(page.getByRole("link", { name: "Sign in", exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Account", exact: true })).toHaveCount(0);
  });
});
