/**
 * Short test and its result: a calm, tutor-free screen ("Question N of M", the calm line, no
 * timer even after time passes, no composer or chat, no item-type or objective ids) and a result
 * in plain words with the "Skills checked" list.
 */

import {
  answerQuestion,
  assertCleanDiagnostics,
  attachPageDiagnostics,
  completeTest,
  createAttempt,
  expect,
  fetchAttempt,
  orderedLessons,
  resetLearner,
  test,
  URLS,
  VIEWPORTS,
  type BrowserContext,
  type Page,
  type PageDiagnostics,
} from "./fixtures";

const TEST_LESSON = orderedLessons().find((lesson) => lesson.hasTest);
const RAW_ID_RE = /\b(?:concept|obj|item|beat|session|track)\.[a-z0-9_]/i;
const FIELD_NAME_RE = /\b(?:item_type|item_id|objective_id|concept_id|session_id|assessment_id)\b/i;
/** Item-type names must not label questions; course text itself is excluded before this check. */
const ITEM_TYPE_RE = /\b(?:multiple[ _]choice|numeric|classification|interpretation|model[ _]task)\b/i;
const TIMER_RE =
  /\btimer\b|\bcountdown\b|\b\d{1,2}:\d{2}\b|\b(?:seconds?|minutes?|mins?|time)\s+(?:left|remaining)\b|\btime'?s up\b/i;
const SCORE_RE = /\d\s*%|\bscore\b|\bpoints?\b|\b\d+\s*\/\s*\d+\b/i;

/** Visible text of <main> without course content (prompts, options, titles), for chrome checks. */
async function chromeText(page: Page): Promise<string> {
  return page.getByRole("main").evaluate((main) => {
    const copy = main.cloneNode(true) as HTMLElement;
    copy.querySelectorAll("[data-course-content]").forEach((node) => node.remove());
    return copy.textContent ?? "";
  });
}

test.describe.configure({ mode: "serial" });

test.describe("short test and result", () => {
  let context: BrowserContext;
  let page: Page;
  let diagnostics: PageDiagnostics;
  let assessmentId: string;
  let total: number;

  test.beforeAll(async ({ browser }) => {
    if (!TEST_LESSON) throw new Error("Content has no lesson that ends with a short test.");
    resetLearner();
    context = await browser.newContext({ baseURL: URLS.signedIn, viewport: VIEWPORTS.desktop });
    page = await context.newPage();
    diagnostics = attachPageDiagnostics(page);
    const unlock = await page.request.put(`${URLS.signedIn}/api/bff/api/curriculum/preferences`, {
      data: { unlock_all: true },
    });
    expect(unlock.status(), "unlock every lesson").toBe(200);
    assessmentId = await createAttempt(page.request, TEST_LESSON.sessionId);
    total = (await fetchAttempt(page.request, assessmentId)).items.length;
  });

  test.afterEach(() => {
    assertCleanDiagnostics(diagnostics, "short test page");
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("the test page is calm: question count, the calm line, no timer, no tutor", async () => {
    await page.clock.install();
    await page.goto(`/test/${encodeURIComponent(assessmentId)}`);
    await expect(
      page.getByRole("heading", { name: `Short test · ${TEST_LESSON?.title ?? ""}`, exact: true, level: 1 }),
    ).toBeVisible();
    await expect(page.getByText(`Question 1 of ${total}`, { exact: true })).toBeVisible();
    await expect(
      page.getByText("Take your time. The tutor steps away during tests.", { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Questions" }).getByRole("button")).toHaveCount(total);

    // Let a long stretch of time pass: nothing may count down, expire or submit on its own.
    await page.clock.fastForward("30:00");
    await expect(page.getByText(`Question 1 of ${total}`, { exact: true })).toBeVisible();
    await expect(page.getByTestId("test-question")).toBeVisible();
    await expect(page.getByTestId("test-result")).toHaveCount(0);
    expect(await page.locator("body").innerText(), "no timer or countdown text").not.toMatch(TIMER_RE);
    await expect(page.getByRole("timer")).toHaveCount(0);
    await expect(page.getByRole("progressbar")).toHaveCount(0);

    await expect(page.getByRole("textbox", { name: "Ask a question" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Send", exact: true })).toHaveCount(0);
    await expect(page.getByTestId("chat-pane")).toHaveCount(0);
    await expect(page.getByTestId("tutor-message")).toHaveCount(0);
  });

  test("questions show no ids or item types, and moving between them keeps the count", async () => {
    const { items } = await fetchAttempt(page.request, assessmentId);
    for (const [index, item] of items.entries()) {
      await expect(page.getByText(`Question ${index + 1} of ${total}`, { exact: true })).toBeVisible();
      await expect(page.getByTestId("test-question")).toHaveAttribute("aria-labelledby", `question-${item.item_id}`);
      const all = await page.getByRole("main").innerText();
      expect(all, `question ${index + 1}: no internal ids`).not.toMatch(RAW_ID_RE);
      expect(all, `question ${index + 1}: no field names`).not.toMatch(FIELD_NAME_RE);
      expect(await chromeText(page), `question ${index + 1}: no item-type label`).not.toMatch(ITEM_TYPE_RE);
      if (index < items.length - 1) await page.getByRole("button", { name: "Next", exact: true }).click();
    }
    await expect(page.getByRole("button", { name: "Next", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Previous", exact: true }).click();
    await expect(page.getByText(`Question ${total - 1} of ${total}`, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: `Question 1, not answered yet`, exact: true }).click();
    await expect(page.getByText(`Question 1 of ${total}`, { exact: true })).toBeVisible();
  });

  test("a saved answer marks its question answered", async () => {
    const { items } = await fetchAttempt(page.request, assessmentId);
    const [first] = items;
    if (!first) throw new Error("The short test has no questions.");
    await answerQuestion(page, assessmentId, first, "correct");
    await expect(page.getByRole("button", { name: "Question 1, answered", exact: true })).toBeVisible();
    // The answer is saved on the server: it is still there after a reload.
    await page.reload();
    await expect(page.getByText(`Question 1 of ${total}`, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Question 1, answered", exact: true })).toBeVisible();
  });

  test("the result is plain: a heading, a short line, and Skills checked", async () => {
    await completeTest(page, page.request, assessmentId, "correct");

    const result = page.getByTestId("test-result");
    await expect(result.getByRole("heading", { name: "You passed", level: 2 })).toBeVisible();
    await expect(result.getByText("Nice work. You showed you understand this lesson.", { exact: true })).toBeVisible();
    await expect(result.getByRole("button", { name: "Take the test again" })).toHaveCount(0);
    await expect(result.getByRole("link", { name: "Back to lessons", exact: true })).toHaveAttribute("href", "/learn");

    const skills = result.getByRole("region", { name: "Skills checked" });
    await expect(skills.getByRole("heading", { name: "Skills checked", level: 3 })).toBeVisible();
    const outcomes = skills.getByRole("listitem");
    await expect(outcomes.first()).toBeVisible();
    for (const outcome of await outcomes.all()) {
      await expect(outcome).toContainText(/^\s*[✓✗]\s*(?:Got it|Not yet): \S/);
    }
    await expect(outcomes.filter({ hasText: "Got it:" }).first()).toBeVisible();

    const text = await result.innerText();
    expect(text, "result shows no internal ids").not.toMatch(RAW_ID_RE);
    expect(text, "result shows no field names").not.toMatch(FIELD_NAME_RE);
    expect(text, "result shows no scores or percentages").not.toMatch(SCORE_RE);
    await expect(page.getByRole("textbox", { name: "Ask a question" })).toHaveCount(0);
    await expect(page.getByTestId("tutor-message")).toHaveCount(0);
  });
});
