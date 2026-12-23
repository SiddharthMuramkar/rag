/**
 * The short test at the end of a lesson, in a real browser: one question at a time with nothing that hurries anyone or
 * gives an answer away, answers that survive a reload and a lost connection, and a result that leads back to the step
 * that teaches each thing.
 */
import { SHORT_TEST } from "../src/copy/shortTest";
import {
  assertCleanDiagnostics,
  assertNoHorizontalOverflow,
  assessmentIdFromUrl,
  attachPageDiagnostics,
  beat,
  completeTest,
  createAttempt,
  expect,
  fetchAttempt,
  handIn,
  lessonPath,
  orderedLessons,
  ownQuestions,
  pickAnswer,
  resetLearner,
  test,
  URLS,
  VIEWPORTS,
  type BrowserContext,
  type Page,
  type PageDiagnostics,
} from "./fixtures";
import { expectNoJargon } from "./helpers/chrome";
import { expectEasyToTap } from "./helpers/taps";

const TIMER_RE = /\btimer\b|\bcountdown\b|\b\d{1,2}:\d{2}\b|\b(?:seconds?|minutes?|time)\s+(?:left|remaining)\b/i;
const JUDGING_RE = /\d\s*%|\bscore|\bfail|\bpass|\bwrong|\bincorrect|\bgrade/i;

test.describe.configure({ mode: "serial" });

test.describe("a lesson's short test", () => {
  const lesson = orderedLessons().find((entry) => ownQuestions(entry.sessionId).length > 0);
  const questions = lesson ? ownQuestions(lesson.sessionId) : [];
  const total = questions.length;
  let context: BrowserContext;
  let page: Page;
  let diagnostics: PageDiagnostics;
  let first: string;

  const dot = (n: number) => page.getByRole("navigation", { name: SHORT_TEST.dots }).getByRole("button", { name: new RegExp(`^Question ${n},`) });
  const at = (n: number) => page.getByText(SHORT_TEST.question(n, total), { exact: true });
  const chrome = () =>
    page.locator("#main-content").filter({ visible: true }).evaluate((main) => {
      const copy = main.cloneNode(true) as HTMLElement;
      copy.querySelectorAll("[data-course-content]").forEach((node) => node.remove());
      return copy.textContent ?? "";
    });

  test.beforeAll(async ({ browser }) => {
    if (!lesson) throw new Error("No lesson in content/lessons has its own test.");
    resetLearner();
    context = await browser.newContext({ baseURL: URLS.signedIn, viewport: VIEWPORTS.desktop });
    page = await context.newPage();
    diagnostics = attachPageDiagnostics(page);
    const unlock = await page.request.put(`${URLS.signedIn}/api/bff/api/curriculum/preferences`, { data: { unlock_all: true } });
    expect(unlock.status(), "unlock every lesson").toBe(200);
    first = await createAttempt(page.request, lesson.sessionId);
  });

  test.afterEach(() => {
    assertCleanDiagnostics(diagnostics, "short test");
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("asks one question at a time, with no clock, no tutor and no answers given away", async () => {
    const received: string[] = [];
    page.on("response", (res) => void res.text().then((body) => received.push(body), () => undefined));
    await page.clock.install();
    await page.goto(`/test/${encodeURIComponent(first)}`);

    await expect(at(1)).toBeVisible();
    await expect(page.getByRole("link", { name: SHORT_TEST.back })).toHaveAttribute("href", lessonPath(lesson!.sessionId));
    await expect(page.getByRole("navigation", { name: SHORT_TEST.dots }).getByRole("button")).toHaveCount(total);
    await expect(page.getByRole("textbox")).toHaveCount(0);

    // A long stretch of time passes. Nothing counts down, expires or hands itself in.
    await page.clock.fastForward("30:00");
    await expect(at(1)).toBeVisible();
    expect(await page.locator("body").innerText()).not.toMatch(TIMER_RE);

    for (let n = 1; n <= total; n += 1) {
      await expect(at(n)).toBeVisible();
      await beat(page);
      if (n < total) await page.getByRole("button", { name: SHORT_TEST.next, exact: true }).click();
    }
    await expectNoJargon(page, "short test");
    await expectEasyToTap(page, "short test");
    const everything = received.join("\n");
    expect(everything).toContain(questions[0].prompt.slice(0, 30));
    for (const { choices } of questions) for (const { reply } of choices) expect(everything).not.toContain(JSON.stringify(reply).slice(1, -1));
    expect(everything).not.toContain("correct_option_id");
  });

  test("keeps an answer through a reload and a lost connection", async () => {
    const { items } = await fetchAttempt(page.request, first);
    const [one, two] = items;
    await dot(1).click();
    await pickAnswer(page, first, one, one.options[0].label);
    await page.reload();
    await expect(page.getByRole("button", { name: one.options[0].label, exact: true })).toHaveAttribute("aria-pressed", "true");

    await page.keyboard.press("ArrowRight");
    await expect(at(2)).toBeVisible();
    await context.setOffline(true);
    await page.keyboard.press("2");
    await expect(page.getByText(SHORT_TEST.offline, { exact: true })).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByText(SHORT_TEST.offline, { exact: true })).toHaveCount(0);
    const { draft_answers: saved } = await fetchAttempt(page.request, first);
    expect(saved[two.item_id]?.answer.selected_option_id).toBe(two.options[1].option_id);
    diagnostics.clear(); // the browser logs the request that couldn't leave
  });

  test("says what is still blank, and lets them finish anyway", async () => {
    await dot(total).click();
    await beat(page);
    await page.getByRole("button", { name: SHORT_TEST.finish, exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "still blank" })).toBeVisible();
    await page.getByRole("button", { name: SHORT_TEST.goTo(3), exact: true }).click();
    await expect(at(3)).toBeVisible();
    // They've been away from the last question since, so it says so again before it hands anything in.
    await dot(total).click();
    await beat(page);
    await page.getByRole("button", { name: SHORT_TEST.finish, exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "still blank" })).toBeVisible();
    await beat(page);
    await handIn(page, first);
    await expect(page.getByText(SHORT_TEST.leftBlank, { exact: true })).toHaveCount(total - 2);
  });

  test("explains what was missed first, and leads to the exact step", async () => {
    await page.getByRole("button", { name: SHORT_TEST.again, exact: true }).click();
    await expect(page).not.toHaveURL(new RegExp(`${first}$`));
    const second = assessmentIdFromUrl(page.url());
    const { items } = await fetchAttempt(page.request, second);
    await completeTest(page, page.request, second, (index) => (index < 2 ? "correct" : "wrong"));

    await expect(page.getByRole("heading", { level: 2, name: SHORT_TEST.headline(2, total, false) })).toBeVisible();
    const missed = page.getByRole("region", { name: SHORT_TEST.toLookAt(total - 2) });
    await expect(missed.getByRole("article")).toHaveCount(total - 2);
    for (const [index, item] of items.slice(2).entries()) {
      const { step, choices } = questions.find((q) => q.prompt === item.prompt)!;
      const article = missed.getByRole("article").nth(index);
      await expect(article.getByRole("heading", { name: item.prompt })).toBeVisible();
      await expect(article).toContainText(choices.find((c) => !c.correct)!.reply.replaceAll("**", ""));
      await expect(article.getByRole("link")).toHaveAttribute("href", `${lessonPath(lesson!.sessionId)}?step=${step}`);
    }
    await expect(page.getByRole("region", { name: SHORT_TEST.gotRight }).getByRole("group")).toHaveCount(2);
    expect(await chrome()).not.toMatch(JUDGING_RE);
    await expectNoJargon(page, "short test result");
    await page.setViewportSize({ width: 360, height: 740 });
    await assertNoHorizontalOverflow(page, "short test result at 360px");
    await page.setViewportSize(VIEWPORTS.desktop);

    const link = missed.getByRole("article").first().getByRole("link");
    const title = (await link.innerText()).replace(/^Step \d: /, "").trim();
    await link.click();
    await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("heading", { level: 2, name: SHORT_TEST.headline(2, total, false) })).toBeVisible();
  });

  test("brings the same questions back in a new order, and a good result leads on", async () => {
    const before = await fetchAttempt(page.request, assessmentIdFromUrl(page.url()));
    await page.getByRole("button", { name: SHORT_TEST.again, exact: true }).click();
    await expect(page).not.toHaveURL(new RegExp(`${before.assessment_id}$`));
    const third = assessmentIdFromUrl(page.url());
    const after = await fetchAttempt(page.request, third);
    const ids = (attempt: typeof before) => attempt.items.map((item) => item.item_id);
    expect(ids(after)).not.toEqual(ids(before));
    expect([...ids(after)].sort()).toEqual([...ids(before)].sort());

    await completeTest(page, page.request, third, "correct");
    await expect(page.getByRole("heading", { level: 2, name: SHORT_TEST.headline(total, total, true) })).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(0);
    await expect(page.getByRole("link", { name: SHORT_TEST.nextLesson })).toHaveAttribute("href", /^\/learn\/session\./);
    expect(await chrome()).not.toMatch(JUDGING_RE);
  });
});
