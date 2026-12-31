/**
 * The two practices in a real browser: from the lesson list to a decision about a real company and on to the next
 * lesson, on a phone; coming back later; and with the backend away.
 */
import { readFileSync } from "node:fs";
import { LABS } from "../src/copy/labs";
import { PLAYER } from "../src/copy/player";
import { PROGRESS } from "../src/copy/progress";
import type { Practice } from "../src/generated/labs";
import { COMPANIES, labHref, PRACTICE_LABS, type PracticeLab } from "../src/lib/curriculum/practiceLabs";
import { assertNoHorizontalOverflow, beat, expect, lessonPath, orderedLessons, resetLearner, test, URLS, VIEWPORTS, type E2EFixtures } from "./fixtures";
import { expectNoJargon } from "./helpers/chrome";
import { expectEasyToTap } from "./helpers/taps";

type Page = E2EFixtures["signedInPage"];

const [CASH, LEND] = PRACTICE_LABS;
const read = (lab: PracticeLab, slug: string) => JSON.parse(readFileSync(`${__dirname}/../src/generated/labs/${lab.id}/${slug}.json`, "utf8")) as Practice;
const lessonAfter = (lab: PracticeLab): string => {
  const ids = orderedLessons().map((lesson) => lesson.sessionId);
  return ids[ids.indexOf(lab.after) + 1];
};
const title = (page: Page) => page.locator(".pl-room h2.pl-title");
const choice = (page: Page, text: string) => page.locator(".pl-choice", { hasText: text });

/** Finishes lessons in order, up to and including this one, the way the lesson page reports them. */
async function finishUpTo(page: Page, last: string): Promise<void> {
  const ids = orderedLessons().map((lesson) => lesson.sessionId);
  for (const id of ids.slice(0, ids.indexOf(last) + 1)) {
    const lesson = `${URLS.signedIn}/api/bff/api/classroom/${encodeURIComponent(id)}`;
    expect((await page.request.put(`${lesson}/progress`, { data: { step: 3, answers: {}, positions: {} } })).status(), id).toBe(200);
    expect((await page.request.post(`${lesson}/finish`)).status(), id).toBe(200);
  }
}

/** Answers the three pages right, one after another. */
async function answerAll(page: Page, practice: Practice): Promise<void> {
  for (const step of practice.steps) {
    await expect(title(page)).toHaveText(step.title);
    const right = step.question.choices.find((c) => c.correct)!;
    await choice(page, right.text).click();
    await expect(page.locator(".pl-reply").filter({ hasText: right.reply.slice(0, 40) })).toBeVisible();
    await assertNoHorizontalOverflow(page, step.title);
    await beat(page);
    await page.getByRole("button", { name: PLAYER.next }).click();
  }
  await expect(title(page)).toHaveText(practice.decision.title);
}

test.beforeEach(() => void resetLearner());

test("the first practice, on a phone: choose, look, decide, say why, and on to the next lesson", async ({ signedInPage: page }) => {
  await page.setViewportSize(VIEWPORTS.mobile);
  await finishUpTo(page, CASH.after);
  const [suggested] = COMPANIES;
  const practice = read(CASH, suggested.slug);

  await page.goto("/learn");
  await page.getByTestId("journey-practice-offer").getByRole("link", { name: CASH.title }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(CASH.title);
  await expectNoJargon(page, "choosing a company");
  await assertNoHorizontalOverflow(page, "choosing a company");
  await expectEasyToTap(page, "choosing a company");
  await page.getByRole("link", { name: LABS.startWith(suggested.name) }).click();
  await answerAll(page, practice);

  const [call] = practice.decision.questions[0].calls;
  await choice(page, call.text).click();
  await expect(page.getByText(call.reply.slice(0, 40)).first()).toBeVisible();
  const [idea] = practice.decision.ideas;
  const savedIdea = page.waitForResponse(
    (res) =>
      res.url().includes("/decision") &&
      res.request().method() === "PUT" &&
      res.ok() &&
      (res.request().postData() ?? "").includes(idea.text),
  );
  await choice(page, idea.text).click();
  await savedIdea;
  await expect(page.getByText(practice.can_do)).toBeVisible();
  await expectNoJargon(page, "deciding");
  await assertNoHorizontalOverflow(page, "deciding");
  await expectEasyToTap(page, "deciding");

  await page.getByRole("link", { name: LABS.nextLesson }).click();
  await expect(page).toHaveURL(new RegExp(`${lessonPath(lessonAfter(CASH))}$`));

  // It's in Notebook (Worth Another Look), and it opens again where they left it, on any device.
  await page.goto("/notebook?tab=review");
  const decided = page.getByTestId("decision-brief-card");
  await expect(decided).toContainText(PROGRESS.decision(suggested.name, call.value, null));
  await expect(decided).toContainText(idea.text);
  await page.evaluate(() => window.localStorage.clear());
  await decided.getByRole("link").click();
  await expect(title(page)).toHaveText(practice.decision.title);
  await expect(choice(page, call.text)).toHaveAttribute("aria-pressed", "true");
  await page.goto(labHref(CASH.id));
  await expect(page.locator(".choose-others li", { hasText: suggested.name })).toContainText(LABS.done);
});

test("the second practice asks two things, and the next course is open without it", async ({ signedInPage: page }) => {
  await finishUpTo(page, LEND.after);
  const next = lessonAfter(LEND);
  await page.goto("/learn");
  await expect(page.getByTestId("journey-primary-cta")).toHaveAttribute("href", lessonPath(next));
  await expect(page.getByTestId("journey-practice-offer").getByRole("link", { name: LEND.title })).toHaveAttribute("href", labHref(LEND.id));

  const company = COMPANIES.at(-1)!;
  const practice = read(LEND, company.slug);
  await page.goto(labHref(LEND.id));
  await page.locator(".choose-others").getByRole("link", { name: company.name }).click();
  await answerAll(page, practice);
  const [lend, own] = practice.decision.questions;
  await expect(page.getByRole("heading", { name: own.prompt })).toHaveCount(0);
  await choice(page, lend.calls[2].text).click();
  await choice(page, own.calls[2].text).click();

  // Their own words get an answer. With no tutor to ask, that's the one written in advance.
  const ownNote = "If fuel got much cheaper for good.";
  const savedNote = page.waitForResponse(
    (res) =>
      res.url().includes("/decision") &&
      res.request().method() === "PUT" &&
      res.ok() &&
      (res.request().postData() ?? "").includes(ownNote),
  );
  await page.getByRole("textbox", { name: LABS.ownWordsLabel }).fill(ownNote);
  await page.getByRole("button", { name: LABS.send }).click();
  await expect(page.locator(".own-words .pl-tutor").first()).not.toBeEmpty();
  await savedNote;
  await page.goto("/notebook?tab=review");
  await expect(page.getByTestId("decision-brief-card")).toContainText(ownNote);
});

test("a practice that isn't open yet says which lesson comes first, and can be opened anyway", async ({ signedInPage: page, signedInDiagnostics }) => {
  signedInDiagnostics.allowResponse((res) => res.status() === 403 && res.url().includes("/api/labs/"));
  await page.goto(labHref(LEND.id, COMPANIES[1].ticker));
  await expect(page.getByRole("heading", { name: LABS.lockedTitle })).toBeVisible();
  expect(signedInDiagnostics.consoleErrors.filter((line) => !/status of 403/.test(line))).toEqual([]);
  signedInDiagnostics.clear();
  await expect(page.getByRole("link", { name: PLAYER.goThere })).toHaveAttribute("href", lessonPath(LEND.after));
  await page.getByRole("button", { name: PLAYER.openAll }).click();
  await expect(title(page)).toHaveText(read(LEND, COMPANIES[1].slug).steps[0].title);
});

test("a decision made while the backend is away is kept, and saved once it's back", async ({ signedInPage: page, signedInDiagnostics }) => {
  signedInDiagnostics.optOut();
  await finishUpTo(page, CASH.after);
  await page.route(/\/api\/labs\//, (route) => route.abort());
  const practice = read(CASH, COMPANIES[0].slug);
  await page.goto(labHref(CASH.id, COMPANIES[0].ticker));
  await answerAll(page, practice);
  const [call] = practice.decision.questions[0].calls;
  await choice(page, call.text).click();
  await expect(page.getByText(LABS.notSaved)).toBeVisible();
  await page.unroute(/\/api\/labs\//);
  await page.reload();
  await expect(choice(page, call.text)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => ((await (await page.request.get(`${URLS.signedIn}/api/bff/api/labs/briefs`)).json()) as { briefs: unknown[] }).briefs.length).toBe(1);
});
