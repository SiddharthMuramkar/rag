/**
 * The whole way through, as one learner: home, the lesson list, lesson 1 to its end, the next lesson, a short test that
 * goes badly and a second one that goes well, the list and the progress page afterwards, and signing out.
 *
 * With cacheComponents, Next keeps recently left routes in the DOM, hidden, so test-id lookups
 * are filtered to visible elements.
 */

import { LESSON_STATUS_LABELS } from "../src/copy/glass/labels";
import { JOURNEY_COPY } from "../src/copy/glass/lessons";
import { HISTORY } from "../src/copy/history";
import { NOTEBOOK } from "../src/copy/notebook";
import { PLAYER } from "../src/copy/player";
import { SHORT_TEST } from "../src/copy/shortTest";
import {
  assertCleanDiagnostics,
  assessmentIdFromUrl,
  attachPageDiagnostics,
  completeTest,
  expect,
  expectStep,
  finishLesson,
  lessonPath,
  lessonWords,
  orderedLessons,
  ownQuestions,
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
const [LESSON_1, LESSON_2, LESSON_3] = LESSONS;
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

  test("home sends a signed-in learner to the lesson list, which starts lesson 1", async () => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/$/);
    const menu = await openAccountMenu(page);
    await menu.getByRole("menuitem", { name: "Go to Lessons" }).click();
    await expect(page).toHaveURL(/\/learn$/);

    await expect(page.getByTestId("journey-hero").getByRole("heading", { level: 1, name: JOURNEY_COPY.heading })).toBeVisible();
    await expect(journeyLessonRow(page, LESSON_1)).toHaveAttribute("data-locked", "false");
    await expect(journeyLessonRow(page, LESSON_1)).toContainText(LESSON_STATUS_LABELS.next);
    await expect(journeyLessonRow(page, LESSON_2)).toHaveAttribute("data-locked", "true");

    await page.getByTestId("journey-primary-cta").click();
    await expect(page).toHaveURL(lessonUrl(LESSON_1));
  });

  test("lesson 1 leads through three steps to the next lesson", async () => {
    await finishLesson(page, LESSON_1.sessionId);
    const next = lessonWords(page).getByRole("link", { name: PLAYER.nextLesson });
    await expect(next).toHaveAttribute("href", lessonPath(LESSON_2.sessionId));
    await next.click();
    await expect(page).toHaveURL(lessonUrl(LESSON_2));
    await expectStep(page, LESSON_2.sessionId, 1);
  });

  test("the end of lesson 2 offers its short test", async () => {
    await finishLesson(page, LESSON_2.sessionId);
    await lessonWords(page).getByRole("button", { name: PLAYER.takeTest, exact: true }).click();
    await expect(page).toHaveURL(/\/test\/asmt[^/?#]+$/);
    await expect(page.getByRole("link", { name: SHORT_TEST.back })).toHaveAttribute("href", lessonPath(LESSON_2.sessionId));
  });

  test("a test that goes badly says what to look at again, and where", async () => {
    const total = await completeTest(page, page.request, assessmentIdFromUrl(page.url()), "wrong");
    expect(total).toBe(ownQuestions(LESSON_2.sessionId).length);
    const result = page.getByTestId("test-result").filter({ visible: true });
    await expect(result.getByRole("heading", { level: 2, name: SHORT_TEST.headline(0, total, false) })).toBeVisible();
    const missed = result.getByRole("region", { name: SHORT_TEST.toLookAt(total) });
    await expect(missed.getByRole("article")).toHaveCount(total);
    for (const link of await missed.getByRole("article").getByRole("link").all()) {
      await expect(link).toHaveAttribute("href", new RegExp(`^${escapeRegex(lessonPath(LESSON_2.sessionId))}\\?step=[123]$`));
    }
    expect(await result.innerText(), "no internal ids in the result").not.toMatch(RAW_ID_RE);
  });

  test("a second try that goes well leads on to lesson 3", async () => {
    const first = assessmentIdFromUrl(page.url());
    await page.getByRole("button", { name: SHORT_TEST.again, exact: true }).click();
    await expect(page).not.toHaveURL(new RegExp(`${escapeRegex(encodeURIComponent(first))}$`));
    const total = await completeTest(page, page.request, assessmentIdFromUrl(page.url()), "correct");
    const result = page.getByTestId("test-result").filter({ visible: true });
    await expect(result.getByRole("heading", { level: 2, name: SHORT_TEST.headline(total, total, true) })).toBeVisible();
    await expect(result.getByRole("link", { name: SHORT_TEST.nextLesson })).toHaveAttribute("href", lessonPath(LESSON_3.sessionId));
  });

  test("the lesson list shows both lessons done and lesson 3 next, in a new window too", async ({
    browser,
  }) => {
    await page.goto("/learn");
    await expect(journeyLessonRow(page, LESSON_2)).toHaveAttribute("data-completed", "true");
    await expect(journeyLessonRow(page, LESSON_2)).toContainText(LESSON_STATUS_LABELS.done);
    await expect(journeyLessonRow(page, LESSON_3)).toHaveAttribute("data-locked", "false");
    await expect(journeyLessonRow(page, LESSON_3)).toContainText(LESSON_STATUS_LABELS.next);

    const fresh = await browser.newContext({ baseURL: URLS.signedIn, viewport: VIEWPORTS.desktop });
    try {
      const freshPage = await fresh.newPage();
      const freshDiagnostics = attachPageDiagnostics(freshPage);
      await freshPage.goto("/learn");
      await expect(journeyLessonRow(freshPage, LESSON_2)).toHaveAttribute("data-completed", "true");
      await expect(journeyLessonRow(freshPage, LESSON_2)).toContainText(LESSON_STATUS_LABELS.done);
      await expect(journeyLessonRow(freshPage, LESSON_3)).toHaveAttribute("data-locked", "false");
      await expect(journeyLessonRow(freshPage, LESSON_3)).toContainText(LESSON_STATUS_LABELS.next);
      assertCleanDiagnostics(freshDiagnostics, "fresh context /learn");
    } finally {
      await fresh.close();
    }
  });

  test("the notebook review tab says what they can do now and keeps the 3-item top nav", async () => {
    await page.goto("/progress");
    await expect(page).toHaveURL(/\/notebook\?tab=review$/);
    await expect(page.getByRole("heading", { name: NOTEBOOK.title, level: 1 })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveText([
      "Lessons",
      "Notebook",
      "Value",
    ]);
    const know = page.getByTestId("progress-know");
    await expect(know).toContainText("You can");
    await expect(page.getByTestId("progress-hero")).toHaveCount(0);
    const text = await page.getByRole("main").innerText();
    expect(text, "no internal ids on the notebook page").not.toMatch(RAW_ID_RE);
  });

  test("the earlier course isn't mentioned to someone new, and its address says there's nothing there", async () => {
    await expect(page.getByTestId("progress-know")).toBeVisible();
    await expect(page.getByRole("link", { name: HISTORY.title })).toHaveCount(0);
    await page.goto("/history");
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveText([
      "Lessons",
      "Notebook",
      "Value",
    ]);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { name: HISTORY.title, level: 1 })).toBeVisible();
    await expect(main.getByText(HISTORY.empty)).toBeVisible();
    await expect(main.getByText(HISTORY.signedOut)).toHaveCount(0);
    await expect(main.getByRole("link", { name: HISTORY.now })).toHaveAttribute(
      "href",
      "/notebook?tab=review&section=done",
    );
  });

  test("the logo leads home, and a lesson leads back to the list", async () => {
    await page.locator("header.lg-glass-bar").filter({ visible: true }).getByRole("link", { name: "Diversified home", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    const menu = await openAccountMenu(page);
    await menu.getByRole("menuitem", { name: "Go to Lessons" }).click();
    await expect(page).toHaveURL(/\/learn$/);
    const journeyHeader = page.locator("header.lg-glass-bar").filter({ visible: true });
    await expect(journeyHeader).toBeVisible();
    await journeyHeader.getByRole("link", { name: "Diversified home", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto(lessonPath(LESSON_1.sessionId));
    const backLink = page.getByRole("banner").getByRole("link", { name: PLAYER.backLabel, exact: true });
    await expect(backLink).toHaveAttribute("href", "/learn");
    await backLink.click();
    await expect(page).toHaveURL(/\/learn$/);
  });

  test("Sign out from the Account menu returns to the landing page", async () => {
    const menu = await openAccountMenu(page);
    await menu.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(new RegExp(`^${escapeRegex(URLS.signedIn)}/?$`));
    await expect(page.getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true })).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("link", { name: "Start Course 1: Accounting" }).first()).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Sign in", exact: true }).first()).toBeVisible();
  });
});
