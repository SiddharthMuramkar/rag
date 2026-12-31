/**
 * One lesson in a real browser: three steps with a widget, a question and a tutor each, a place that is kept, and an
 * honest page when something is in the way.
 */
import { PLAYER } from "../src/copy/player";
import {
  STEPS,
  answerStep,
  expect,
  expectStep,
  expectWrapUp,
  finishLesson,
  firstLessonIds,
  goOn,
  lessonFile,
  lessonPath,
  lessonWords,
  openLesson,
  resetLearner,
  signedInBffUrl,
  test,
} from "./fixtures";

const [FIRST, SECOND] = firstLessonIds(2);

test.beforeEach(() => {
  resetLearner();
});

test("a wrong answer explains itself, a right one settles it, and the end lists what they can do", async ({ signedInPage: page }) => {
  await openLesson(page, FIRST);
  await expect(page.getByRole("region", { name: PLAYER.picture, exact: true })).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  await answerStep(page, FIRST, 1, "wrong");
  await answerStep(page, FIRST, 1);
  await expect(lessonWords(page).getByRole("region", { name: "Question" }).getByRole("button").first()).toHaveAttribute("aria-disabled", "true");
  await goOn(page);
  for (const step of [2, 3] as const) {
    await expectStep(page, FIRST, step);
    await goOn(page); // nobody has to answer: the first press may only go down to the question, the next one moves on
    if (await lessonWords(page).getByRole("heading", { level: 2, name: lessonFile(FIRST).steps[step - 1].title }).isVisible()) await goOn(page);
  }
  await expectWrapUp(page);
  await expect(lessonWords(page).getByRole("listitem")).toHaveText(lessonFile(FIRST).steps.map((step) => step.goal));
  await lessonWords(page).getByRole("link", { name: PLAYER.nextLesson }).click();
  await expectStep(page, SECOND, 1);
});

/** What a phone waits for, compressed. React and Next.js are about 120 KB of it. */
const MOST_SCRIPT_KB = 200;

test("opens fast on a phone: little code before it works, and the rest only afterwards", async ({ signedInPage: page }) => {
  const html = await (await page.goto(lessonPath(FIRST)))!.text();
  await expectStep(page, FIRST, 1);
  const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"[^>]*>/g)].filter(([tag]) => !/nomodule/i.test(tag)).map(([, src]) => src);
  expect(scripts.length).toBeGreaterThan(5);
  const kilobytes = await page.evaluate((paths) => {
    const loaded = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    return loaded.filter((r) => paths.includes(new URL(r.name).pathname)).reduce((sum, r) => sum + r.encodedBodySize, 0) / 1024;
  }, scripts);
  expect(kilobytes).toBeGreaterThan(50);
  expect(kilobytes).toBeLessThan(MOST_SCRIPT_KB);
});

test("their place and their answers are there on another device, and one step has its own address", async ({ signedInPage: page, browser }) => {
  await openLesson(page, FIRST);
  await answerStep(page, FIRST, 1);
  const saved = page.waitForResponse((res) => res.request().method() === "PUT" && res.ok() && (res.request().postDataJSON() as { step?: number }).step === 2);
  await goOn(page);
  await expectStep(page, FIRST, 2);
  await saved;

  const elsewhere = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const other = await elsewhere.newPage();
    await openLesson(other, FIRST, 2);
    await other.getByTestId("step-pill").click();
    await other.getByTestId("step-popover").locator('button[data-step-place="1"]').click();
    await expectStep(other, FIRST, 1);
    await expect(lessonWords(other).getByRole("button", { pressed: true })).toHaveCount(1);
  } finally {
    await elsewhere.close();
  }

  await page.goto(`${lessonPath(FIRST)}?step=3`);
  await expectStep(page, FIRST, 3);
  await expect(page).toHaveURL(new RegExp(`${lessonPath(FIRST)}$`));
});

test("the tutor answers about the step on screen, and the talk is still there later", async ({ signedInPage: page }) => {
  await openLesson(page, FIRST);
  const talk = page.getByRole("region", { name: "Conversation with the tutor" }).filter({ visible: true });
  await page.getByRole("button", { name: PLAYER.simpler, exact: true }).click();
  await expect(talk).toContainText(lessonFile(FIRST).steps[0].simpler.replaceAll("**", "").slice(0, 40));

  const question = "What happens to the owner's money if the business closes?";
  const ask = page.getByRole("textbox", { name: PLAYER.ask });
  await ask.fill(question);
  await ask.press("Enter");
  await expect(ask).toHaveValue("");
  await expect(talk.getByText(question, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: PLAYER.example, exact: true })).toBeEnabled(); // the reply is complete
  await expect(talk.getByRole("alert")).toHaveCount(0);

  await page.reload();
  await expect(talk.getByText(question, { exact: true })).toBeVisible();
});

test("the lesson still works while the backend is away, and catches up when it returns", async ({ signedInPage: page, signedInDiagnostics }) => {
  signedInDiagnostics.optOut(); // the browser logs every call that fails
  await page.route("**/api/bff/**", (route) => route.abort());
  await openLesson(page, FIRST);
  await answerStep(page, FIRST, 1);
  await goOn(page);
  await expectStep(page, FIRST, 2);

  const saved = page.waitForResponse((res) => res.request().method() === "PUT" && res.ok());
  await page.unroute("**/api/bff/**");
  expect(((await (await saved).json()) as { step: number }).step).toBe(2);
});

test("a lesson that comes later says what comes first, and opens for someone who wants it now", async ({ signedInPage: page, signedInDiagnostics }) => {
  signedInDiagnostics.allowResponse((res) => res.status() === 403 && res.url().includes(encodeURIComponent(SECOND)));
  await page.goto(lessonPath(SECOND));
  const notYet = page.getByRole("alert").filter({ hasText: PLAYER.lockedTitle });
  await expect(notYet.getByRole("link", { name: PLAYER.goThere })).toHaveAttribute("href", lessonPath(FIRST));
  await notYet.getByRole("button", { name: PLAYER.openAll }).click();
  await expectStep(page, SECOND, 1);
  expect(signedInDiagnostics.consoleErrors.filter((line) => !line.includes("status of 403"))).toEqual([]);
  signedInDiagnostics.clear();
});

test("finishing one lesson opens the next, whoever asks first", async ({ signedInPage: page }) => {
  await openLesson(page, FIRST);
  await finishLesson(page, FIRST);
  await page.goto(lessonPath(SECOND));
  await expectStep(page, SECOND, 1);
  await page.getByTestId("step-pill").click();
  await expect(page.getByTestId("step-popover").locator("button[data-step-place]")).toHaveCount(STEPS.length);
});

test("a tab left open from the older version is asked to refresh", async ({ signedInPage: page }) => {
  for (const [method, address] of [["POST", `/api/lesson/${FIRST}/turn/stream`], ["GET", "/api/widgets/catalog"]] as const) {
    const answer = await page.request.fetch(signedInBffUrl(address), { method, data: method === "POST" ? { action: "continue" } : undefined });
    expect(answer.status(), address).toBe(410);
    expect(await answer.json()).toEqual({ detail: { error: "page_updated", message: "This page has been updated. Refresh it to carry on." } });
  }
});
