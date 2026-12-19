/**
 * Golden learner journey on the restored PR #57 UI/UX:
 * Home Start Learning -> /learn (CourseJourneyView) -> lesson 1 finished step by step ->
 * lesson 2 widget interaction + completion -> first tested lesson -> failed test with review
 * links -> retake that passes (Liquid Glass result view) -> CourseJourneyView shows Done / Up
 * next (survives reload) -> /progress plain labels -> /history from Account menu -> logo &
 * lesson back navigation -> Sign out returning to /. One signed-in context runs the journey.
 *
 * With cacheComponents, Next keeps recently left routes in the DOM, hidden, so test-id lookups
 * are filtered to visible elements.
 */

import {
  advanceOneStep,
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
import { ACCOUNT_MENU_LABEL } from "./helpers/chrome";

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

function journeyLessonRow(page: Page, lesson: ContentLesson): Locator {
  return page.getByTestId(`journey-lesson-${lesson.sessionId}`).filter({ visible: true });
}

function readinessCard(page: Page): Locator {
  return page.getByTestId("readiness-card").filter({ visible: true });
}

async function openAccountMenu(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true }).click();
  const menu = page.getByRole("menu", { name: ACCOUNT_MENU_LABEL });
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

  test("home sends a signed-in learner to Course Journey, which starts lesson 1", async () => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole("banner").getByRole("link", { name: "Start Learning", exact: true }).click();
    await expect(page).toHaveURL(/\/learn$/);

    await expect(page.getByRole("heading", { level: 1, name: "Your course journey" })).toBeVisible();
    await expect(page.getByTestId("journey-summary").filter({ visible: true })).toContainText(
      `0 of ${LESSONS.length} lessons complete · 0 of 7 courses complete`,
    );

    const primaryCta = page.getByTestId("journey-primary-cta").filter({ visible: true });
    await expect(primaryCta).toContainText("Start Lesson 1");
    await expect(journeyLessonRow(page, LESSON_1)).toHaveAttribute("data-state", "open");
    await expect(journeyLessonRow(page, LESSON_1)).toHaveAttribute("data-locked", "false");
    await expect(journeyLessonRow(page, LESSON_1).getByText("Up next", { exact: true })).toBeVisible();
    await expect(journeyLessonRow(page, LESSON_2)).toHaveAttribute("data-state", "locked");
    await expect(journeyLessonRow(page, LESSON_2)).toHaveAttribute("data-locked", "true");

    await primaryCta.click();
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

  test("interacting with a visual widget and finishing lesson 2 leaves the tested lesson up next", async () => {
    // Advance from step 1 to step 2 where Statement Sorter (v2) or StatementExplorer (v1) mounts.
    await advanceOneStep(page, LESSON_2.sessionId);

    const visual = page.getByTestId("visual-pane").filter({ visible: true });
    await expect(visual.getByTestId("visual-empty")).toHaveCount(0);
    await expect(visual.getByTestId("stage-maximize-toggle")).toBeVisible();

    const sorterBoard = visual.getByRole("region", { name: "Classification board" });
    if ((await sorterBoard.count()) > 0) {
      await expect(sorterBoard).toBeVisible();
      const firstAssign = sorterBoard.getByRole("button", { name: /Assign .* to Income Statement/i }).first();
      await firstAssign.click();
      await expect(firstAssign).toHaveAttribute("aria-pressed", "true");
      await expect(sorterBoard).toContainText("1 of 6 sorted");

      const nflxRadio = visual.getByRole("radio", { name: "NFLX", exact: true });
      await nflxRadio.click();
      await expect(nflxRadio).toHaveAttribute("aria-checked", "true");
    } else {
      const statementTabs = visual.getByRole("tablist", { name: "Financial statement" });
      await expect(statementTabs).toBeVisible();
      const inactiveTab = statementTabs.locator('button[role="tab"][aria-selected="false"]').first();
      await expect(inactiveTab).toBeVisible();
      const tabName = (await inactiveTab.innerText()).replace(/\s+/g, " ").trim();
      const targetTab = statementTabs.getByRole("tab", { name: tabName, exact: true });
      await targetTab.click();
      await expect(targetTab).toHaveAttribute("aria-selected", "true");
    }

    // Finish step 2 and any remaining steps in lesson 2.
    await passEveryStep(page, LESSON_2.sessionId);
    await expect(readinessCard(page).getByRole("heading", { name: "Lesson finished" })).toBeVisible();

    await page.goto("/learn");
    await expect(page.getByRole("heading", { level: 1, name: "Your course journey" })).toBeVisible();
    await expect(page.getByTestId("journey-summary").filter({ visible: true })).toContainText(
      `2 of ${LESSONS.length} lessons complete`,
    );

    const primaryCta = page.getByTestId("journey-primary-cta").filter({ visible: true });
    await expect(primaryCta).toContainText("Continue");
    await expect(journeyLessonRow(page, LESSON_1)).toHaveAttribute("data-state", "completed");
    await expect(journeyLessonRow(page, LESSON_2)).toHaveAttribute("data-state", "completed");
    await expect(journeyLessonRow(page, TEST_LESSON)).toHaveAttribute("data-state", "open");
    await expect(journeyLessonRow(page, TEST_LESSON).getByText("Up next", { exact: true })).toBeVisible();

    await primaryCta.click();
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
    await expect(result.locator('section[data-result="review"].lg-glass-card')).toBeVisible();
    await expect(result.getByRole("heading", { name: "Not yet. Review these, then try again" })).toBeVisible();
    await expect(result.getByRole("heading", { name: "You passed" })).toHaveCount(0);

    const reviewList = result.getByRole("list", { name: "What to review next" });
    await expect(reviewList).toBeVisible();
    const tutorReviewButtons = reviewList.getByRole("button", { name: /Review with Tutor/i });
    if ((await tutorReviewButtons.count()) > 0) {
      await expect(tutorReviewButtons.first()).toBeVisible();
      await expect(tutorReviewButtons.first()).toBeEnabled();
      expect(await reviewList.innerText(), "review handoffs must not leak internal ids").not.toMatch(RAW_ID_RE);
    } else {
      const reviewLinks = reviewList.getByRole("link");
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
    }
    const skills = result.getByRole("region", { name: "Skills checked" });
    await expect(skills.getByRole("heading", { name: "Skills checked", level: 3 })).toBeVisible();
    await expect(skills.getByRole("listitem").first()).toContainText(/^\s*✗\s*Not yet: \S/);
  });

  test("a retake with right answers passes in Liquid Glass result view and opens the next lesson", async () => {
    const failedId = assessmentIdFromUrl(page.url());
    await page.getByRole("button", { name: "Take the test again", exact: true }).click();
    await expect(page).not.toHaveURL(new RegExp(`/test/${escapeRegex(encodeURIComponent(failedId))}$`));
    await expect(page).toHaveURL(/\/test\/[^/?#]+$/);
    const retakeId = assessmentIdFromUrl(page.url());

    await completeTest(page, page.request, retakeId, "correct");
    const result = page.getByTestId("test-result").filter({ visible: true });
    await expect(result.locator('section[data-result="passed"].lg-glass-card')).toBeVisible();
    await expect(result.getByRole("heading", { name: "You passed" })).toBeVisible();
    await expect(result).toContainText("Nice work. You showed you understand this lesson.");
    await expect(result.getByRole("heading", { name: "Question feedback", level: 3 })).toBeVisible();
    await expect(result.locator('[data-feedback="correct"]').first()).toBeVisible();
    await expect(result.getByRole("button", { name: "Take the test again" })).toHaveCount(0);
    const next = result.getByRole("link", { name: `Next lesson: ${AFTER_TEST.title}` });
    await expect(next).toHaveAttribute("href", lessonPath(AFTER_TEST.sessionId));
  });

  test("Course Journey shows the tested lesson Done and the next one Up next, also after a reload", async ({
    browser,
  }) => {
    await page.goto("/learn");
    const tested = journeyLessonRow(page, TEST_LESSON);
    await expect(tested).toHaveAttribute("data-state", "completed");
    await expect(tested.getByText("Done", { exact: true })).toBeVisible();
    const upNext = journeyLessonRow(page, AFTER_TEST);
    await expect(upNext).toHaveAttribute("data-state", "open");
    await expect(upNext.getByText("Up next", { exact: true })).toBeVisible();

    const fresh = await browser.newContext({ baseURL: URLS.signedIn, viewport: VIEWPORTS.desktop });
    try {
      const freshPage = await fresh.newPage();
      const freshDiagnostics = attachPageDiagnostics(freshPage);
      await freshPage.goto("/learn");
      await expect(journeyLessonRow(freshPage, TEST_LESSON)).toHaveAttribute("data-state", "completed");
      await expect(journeyLessonRow(freshPage, AFTER_TEST)).toHaveAttribute("data-state", "open");
      assertCleanDiagnostics(freshDiagnostics, "fresh context /learn");
    } finally {
      await fresh.close();
    }
  });

  test("Your progress uses plain labels", async () => {
    await page.goto("/progress");
    await expect(page.getByRole("heading", { name: "Your progress", level: 1 })).toBeVisible();
    const class1 = page.getByRole("progressbar", { name: /^Course 1 · / });
    await expect(class1).toHaveAttribute("aria-valuetext", `3 of ${CLASS_1_TOTAL} lessons done`);
    const know = page.getByTestId("progress-know").filter({ visible: true });
    await expect(know.getByRole("heading", { name: "What you know" })).toBeVisible();
    await expect(know.getByText(/^(Not started|New|Practicing|Mastered)$/).first()).toBeVisible();
    const text = await page.getByRole("main").innerText();
    expect(text, "no internal ids on the progress page").not.toMatch(RAW_ID_RE);
    expect(text, "no raw level codes").not.toMatch(/\b(unseen|introduced)\b/);
  });

  test("History opens from the Account menu", async () => {
    const menu = await openAccountMenu(page);
    await menu.getByRole("menuitem", { name: /History/ }).click();
    await expect(page).toHaveURL(/\/history$/);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { name: "History", level: 1 })).toBeVisible();
    // A signed-in learner sees their history, never the signed-out prompt.
    await expect(main.getByText("These results are from the earlier version of the course.")).toBeVisible();
    await expect(main.getByRole("link", { name: "Your progress", exact: true })).toHaveAttribute("href", "/progress");
    await expect(main.getByText("Sign in to see your history.")).toHaveCount(0);
  });

  test("app header logo reaches /, while lesson header stays Back to Lessons -> /learn", async () => {
    await page.locator("header.lg-glass-bar").filter({ visible: true }).getByRole("link", { name: "Diversified home", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.getByRole("banner").getByRole("link", { name: "Start Learning", exact: true }).click();
    await expect(page).toHaveURL(/\/learn$/);
    const journeyHeader = page.locator("header.lg-glass-bar").filter({ visible: true });
    await expect(journeyHeader).toBeVisible();
    await journeyHeader.getByRole("link", { name: "Diversified home", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto(lessonPath(LESSON_1.sessionId));
    const lessonHeader = page.locator('header[data-variant="lesson"].lg-glass-bar').filter({ visible: true });
    await expect(lessonHeader).toBeVisible();
    const backLink = lessonHeader.getByRole("link", { name: "Back to Lessons", exact: true });
    await expect(backLink).toHaveAttribute("href", "/learn");
    await expect(lessonHeader.getByRole("link", { name: "Home", exact: true })).toHaveCount(0);
    await expect(lessonHeader.getByRole("link", { name: "How It Works", exact: true })).toHaveCount(0);
    await backLink.click();
    await expect(page).toHaveURL(/\/learn$/);
  });

  test("Sign out from the Account menu returns to the landing page", async () => {
    const menu = await openAccountMenu(page);
    await menu.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(new RegExp(`^${escapeRegex(URLS.signedIn)}/?$`));
    await expect(page.getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true })).toHaveCount(0);
    await expect(page.getByRole("banner").getByRole("link", { name: "Start Learning", exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Sign in", exact: true }).first()).toBeVisible();
  });
});
