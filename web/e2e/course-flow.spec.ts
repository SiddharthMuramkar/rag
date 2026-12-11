import { readFile } from "node:fs/promises";
import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
  type Locator,
  type Page,
  type Request,
  type Response,
} from "@playwright/test";

// Offline end-to-end journey audit (v2 SPEC V2-M8). The backend runs with RAGBOT_OFFLINE=1 and a temp
// RAGBOT_STATE_DB (playwright.config.ts): its tutor, widget and assessment models are deterministic, and it keeps
// the one offline learner's progress in SQLite. The first suite is that learner's journey, in order:
//   1. /learn shows the 7 courses (ACC-101 .. CLC-501) with only Course 1 Lesson 1 open;
//   2. Course 1 Lesson 1 welcomes itself: a streamed greeting and a colorful, clickable concept map;
//   3. "I don't understand" makes the tutor adapt: a simpler visual under the Adapted Visual Breakdown pill;
//   4. every concept, a failed Mastery Test, its remediation, then a passed retake: Lesson 1 mastered, Lesson 2 open;
//   5. a reload and a brand-new browser find the same, from the backend's store;
//   6. Unlock All opens Course 7 at once, and the store keeps the preference;
//   7. with every lesson open, a later lesson's slider updates its outputs live and reaches the tutor.
// Throughout (the V2-A1 audit): the browser reports no error at all (console.error, an uncaught exception); the
// journey map and the studio fit a phone (390x844) and the desktop (1440x900) without scrolling sideways, in the
// light and in the dark theme; a second "I don't understand" brings a second, different visual; and the passed
// test is in the backend's store the moment it is graded: a hard reload straight after finds it.
// Lesson 1's mastery test is the same on every run and on a retake. Its answer key, from the course catalog's key
// takeaways (q1-q4, one per concept step) and the post-class bank (q5, session 2: revenue recognised in the first
// year of a $150 million three-year contract):
//   q1 "forecasting", q2 "depreciation", q3 "multi-year", q4 "typically", q5 "$ 50 million".

/** The 7 courses in journey order, with their codes. */
const COURSES = [
  ["accounting", "ACC-101"],
  ["statistics", "STAT-102"],
  ["foundations-of-finance", "FIN-103"],
  ["corporate-finance", "CF-201"],
  ["valuation", "VAL-301"],
  ["investment-philosophies", "INV-401"],
  ["corporate-life-cycle", "CLC-501"],
] as const;

// Course 1 (Accounting), Lesson 1: a ConceptBreakdownMap opens it; Lesson 2 opens when it is mastered.
const LESSON_1 = "acc-01-financial-statements-overview";
const LESSON_1_TITLE = "Financial Statements: The Language of Business";
const LESSON_1_URL = `/learn/accounting?lesson=${LESSON_1}`;
const LESSON_2 = "acc-02-income-statement";
const LESSON_2_TITLE = "The Income Statement: Revenue to Net Income";
const LESSON_3 = "acc-03-balance-sheet";
const STEP_TITLES = [
  "Why Accounting Exists",
  "The Three Core Statements",
  "Cash vs. Accrual Thinking",
  "Reading a Real Filing",
];
/** One answer per question, in order: an option's text (all five are multiple choice). */
type Answers = [string, string, string, string, string];
const WRONG: Answers = ["depreciation", "forecasting", "forecasting", "forecasting", "$ 75 million"];
const RIGHT: Answers = ["forecasting", "depreciation", "multi-year", "typically", "$ 50 million"];

// Course 3 (Foundations of Finance), Lesson 5: its first widget, a CashFlowTimelineChart, has a slider.
const SLIDER_LESSON = "fin-05-equity-and-option-basics";
const SLIDER_LESSON_URL = `/learn/foundations-of-finance?lesson=${SLIDER_LESSON}`;
const SLIDER_STEP_TITLE = "Dividend Discount Intuition";

const JOURNEY_API = "/api/rag/api/course/journey";
const PROGRESS_API = "/api/rag/api/course/progress";
const PREFERENCES_API = "/api/rag/api/course/preferences";
const GRADE_API = "/api/rag/api/course/assessment/grade";
const TURN_PATH = /\/api\/rag\/api\/course\/lessons\/([^/]+)\/turn$/;

/** The two viewports every page of the journey has to fit: the suite's desktop, and a phone. */
const DESKTOP = { width: 1440, height: 900 } as const;
const MOBILE = { width: 390, height: 844 } as const;

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The Lesson Flow rail: one pill per concept step, the Mastery Test pill and the call to action. */
function rail(page: Page): Locator {
  return page.getByRole("navigation", { name: "Lesson steps" });
}

function thread(page: Page): Locator {
  return page.getByRole("main", { name: "Conversation" });
}

/**
 * What the learner sees. Next keeps the pages the learner came from in the document, hidden (cacheComponents):
 * a lookup by role skips them, and a lookup by test id or attribute goes through here to skip them too.
 */
function seen(page: Page, selector: string): Locator {
  return page.locator(`${selector}:visible`);
}

/** A test id on the page in view (see `seen`). */
function shown(page: Page, testId: string): Locator {
  return seen(page, `[data-testid="${testId}"]`);
}

/** The journey list of the page in view; the course, lesson and toggle ids are looked up inside it. */
function journeyList(page: Page): Locator {
  return page.getByRole("list", { name: "Courses in order" });
}

/** The Unlock All switch of the page in view (`data-testid="unlock-all-toggle"`). */
function unlockAllSwitch(page: Page): Locator {
  return page.getByRole("switch", { name: "Unlock All / Jump Ahead" });
}

/** Records what the browser reports as an error on `page`: a console.error, or an exception nothing caught. */
function watchErrors(page: Page, errors: string[]) {
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console.error: ${message.text()} (${page.url()})`);
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message} (${page.url()})`));
}

/** How far the page itself scrolls sideways, in pixels: 0 when it fits (a widget may still scroll in its own box). */
function sidewaysOverflow(page: Page): Promise<number> {
  return page.evaluate(() => {
    const root = document.documentElement;
    return Math.max(root.scrollWidth, document.body.scrollWidth) - root.clientWidth;
  });
}

/** The page in view fits a phone and the desktop without scrolling sideways. Ends on the desktop viewport. */
async function expectFitsBothViewports(page: Page, where: string) {
  for (const [name, viewport] of [["phone", MOBILE], ["desktop", DESKTOP]] as const) {
    await page.setViewportSize(viewport);
    await expect
      .poll(() => sidewaysOverflow(page), { message: `${where} scrolls sideways on a ${name} (${viewport.width}px wide)` })
      .toBeLessThanOrEqual(0);
  }
}

/** Switches the theme with the header's switch, and waits until the document has it. */
async function switchTheme(page: Page, theme: "light" | "dark") {
  const toggle = page.getByRole("button", { name: "Dark mode" }).first();
  await expect(toggle).toHaveAttribute("aria-pressed", String(theme !== "dark"));
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", String(theme === "dark"));
  if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  else await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
}

/** Waits until the tutor turn has finished streaming: the rail's call to action is enabled again. */
async function settled(page: Page) {
  await expect(rail(page).locator("[data-cta]")).toBeEnabled();
}

/** The journey list once the server's journey is on the page. */
async function journeyReady(page: Page): Promise<Locator> {
  const courses = journeyList(page);
  await expect(courses).toHaveAttribute("data-journey", "ready");
  return courses;
}

/** The lesson a turn request is for, when the request is a lesson turn. */
function turnLesson(url: string): string | null {
  const match = TURN_PATH.exec(new URL(url).pathname);
  return match ? decodeURIComponent(match[1] ?? "") : null;
}

/** The next answered lesson turn of `action`: its SSE stream is read once the turn has ended. */
function nextTurn(page: Page, action: string): Promise<Response> {
  return page.waitForResponse((response) => {
    const request = response.request();
    if (request.method() !== "POST" || turnLesson(response.url()) === null) return false;
    return (request.postDataJSON() as { action?: unknown } | null)?.action === action;
  });
}

type SseFrame = { event: string; data: Record<string, unknown> };

/** The frames of an SSE stream, in order: each event's name and its JSON payload. */
async function sseFrames(response: Response): Promise<SseFrame[]> {
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("text/event-stream");
  const frames: SseFrame[] = [];
  for (const block of (await response.text()).split(/\r?\n\r?\n/)) {
    const lines = block.split(/\r?\n/);
    const event = lines.find((line) => line.startsWith("event: "))?.slice("event: ".length).trim();
    const data = lines.find((line) => line.startsWith("data: "))?.slice("data: ".length);
    if (event) frames.push({ event, data: data ? (JSON.parse(data) as Record<string, unknown>) : {} });
  }
  return frames;
}

/** The event names of an SSE stream, in order. */
async function sseEvents(response: Response): Promise<string[]> {
  return (await sseFrames(response)).map((frame) => frame.event);
}

/** What a turn's adaptive_widget frame says: the widget the tutor swapped in, the one it replaced, and the angle. */
function adaptation(frames: SseFrame[]): { widget: string; previous_widget: string; simplification_angle: string } {
  const frame = frames.find((candidate) => candidate.event === "adaptive_widget");
  expect(frame, "the turn has an adaptive_widget frame").toBeDefined();
  expect(frame?.data).toMatchObject({ triggered: true });
  return frame?.data as { widget: string; previous_widget: string; simplification_angle: string };
}

/** Makes the offline learner new again in the backend's store, so the suite can start over (a retry, a rerun). */
async function resetLearner(request: APIRequestContext) {
  const journey = await request.get(JOURNEY_API);
  expect(journey.ok()).toBe(true);
  const stored = (await journey.json()) as { persisted: boolean; storage_backend: string; state: object };
  // The suite is about the SQLite store: without one (a backend started by hand) it cannot prove anything.
  expect(stored).toMatchObject({ persisted: true, storage_backend: "sqlite" });
  const saved = await request.post(PROGRESS_API, {
    data: { state: { ...stored.state, lessons: {}, last_lesson_id: null, unlock_all_mode: false } },
  });
  expect(saved.ok()).toBe(true);
  expect(await saved.json()).toMatchObject({ persisted: true, journey: { mastered_lessons: 0, unlock_all_mode: false } });
}

async function answerTest(page: Page, answers: Answers) {
  const form = page.getByRole("form", { name: /Mastery Test$/ });
  await expect(form).toBeVisible();
  const questions = form.locator("fieldset");
  await expect(questions).toHaveCount(answers.length);
  for (const [index, answer] of answers.entries()) {
    await questions.nth(index).getByRole("radio", { name: new RegExp(`\\. ${escape(answer)}$`) }).check();
  }
  await form.getByRole("button", { name: "Submit Lesson Test" }).click();
}

/** Lesson 1 mastered, Lesson 2 open, everything after it still locked: the journey after the passed test. */
async function expectLessonOneMastered(page: Page) {
  const courses = await journeyReady(page);
  await expect(courses.getByTestId(`journey-lesson-${LESSON_1}`)).toHaveAttribute("data-mastered", "true");
  await expect(courses.getByTestId(`journey-lesson-${LESSON_2}`)).toHaveAttribute("data-locked", "false");
  await expect(courses.getByTestId(`journey-lesson-${LESSON_2}`)).toHaveAttribute("data-mastered", "false");
  await expect(courses.getByTestId(`journey-lesson-${LESSON_3}`)).toHaveAttribute("data-locked", "true");
  await expect(courses.getByTestId("journey-course-statistics")).toHaveAttribute("data-locked", "true");
  await expect(shown(page, "journey-summary")).toContainText("1 of 45 lessons mastered");
  await expect(shown(page, "journey-primary-cta")).toContainText("Continue: Lesson 2");
}

test.describe("The beginner journey: Course 1 Lesson 1 to mastery, kept by the backend", () => {
  test.describe.configure({ mode: "serial" });

  let context: BrowserContext;
  let page: Page;
  /** The action of every lesson turn the learner's page asked for, in order. */
  const turnActions: string[] = [];
  /** Every error a page of this journey reported (`watchErrors`): there must be none. */
  const browserErrors: string[] = [];

  /** A browser that has never been here: nothing in its storage, so what it shows is the backend's. */
  async function inNewBrowser(visit: (fresh: Page, turns: string[]) => Promise<void>) {
    const browser = context.browser();
    if (!browser) throw new Error("the context has no browser");
    const other = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width: 1440, height: 900 } });
    try {
      const fresh = await other.newPage();
      watchErrors(fresh, browserErrors);
      const turns: string[] = [];
      fresh.on("request", (request) => {
        if (request.method() === "POST" && turnLesson(request.url()) !== null) turns.push(request.url());
      });
      await visit(fresh, turns);
    } finally {
      await other.close();
    }
  }

  test.beforeAll(async ({ browser }, testInfo) => {
    context = await browser.newContext({ ...testInfo.project.use, baseURL: testInfo.project.use.baseURL });
    await resetLearner(context.request);
    turnActions.length = 0;
    browserErrors.length = 0;
    page = await context.newPage();
    watchErrors(page, browserErrors);
    page.on("request", (request) => {
      if (request.method() !== "POST" || turnLesson(request.url()) === null) return;
      turnActions.push(String((request.postDataJSON() as { action?: unknown } | null)?.action));
    });
  });

  test.afterEach(() => {
    expect(browserErrors, "the browser reported an error during the journey").toEqual([]);
  });

  test.afterAll(async () => {
    await context?.close();
  });

  test("1. /learn shows the 7 courses in order, with only Course 1 Lesson 1 open to a new learner", async () => {
    await page.goto("/learn");
    await expect(page.getByRole("heading", { level: 1, name: "Your course journey" })).toBeVisible();

    const courses = await journeyReady(page);
    const courseItems = courses.locator('[data-testid^="journey-course-"]');
    await expect(courseItems).toHaveCount(7);
    expect(await courseItems.evaluateAll((items) => items.map((item) => item.getAttribute("data-testid")))).toEqual(
      COURSES.map(([slug]) => `journey-course-${slug}`),
    );
    for (const [index, [slug, code]] of COURSES.entries()) {
      const course = courses.getByTestId(`journey-course-${slug}`);
      await expect(course).toContainText(code);
      await expect(course).toHaveAttribute("data-locked", index === 0 ? "false" : "true");
      await expect(course).toHaveAttribute("data-completed", "false");
    }
    await expect(courses.getByTestId(`journey-lesson-${LESSON_1}`)).toHaveAttribute("data-locked", "false");
    await expect(courses.getByTestId(`journey-lesson-${LESSON_2}`)).toHaveAttribute("data-locked", "true");
    await expect(courses.locator('[data-testid^="journey-lesson-"]')).toHaveCount(45);
    await expect(courses.locator('[data-testid^="journey-lesson-"][data-locked="false"]')).toHaveCount(1);
    await expect(shown(page, "journey-summary")).toContainText("0 of 45 lessons mastered");
    await expect(shown(page, "journey-primary-cta")).toContainText("Start Course 1: Accounting");
    await expect(unlockAllSwitch(page)).toHaveAttribute("aria-checked", "false");

    // The journey map fits a phone as well as the desktop, in the light and in the dark theme.
    await expectFitsBothViewports(page, "the journey map");
    await switchTheme(page, "dark");
    await expect(courses.getByTestId(`journey-lesson-${LESSON_1}`)).toBeVisible();
    await expectFitsBothViewports(page, "the journey map in the dark theme");
    await switchTheme(page, "light");

    // A locked lesson's own URL says why it is locked, and asks nothing of the tutor.
    await inNewBrowser(async (fresh, turns) => {
      await fresh.goto(`/learn/accounting?lesson=${LESSON_2}`);
      await expect(fresh.getByTestId("lesson-locked")).toBeVisible();
      await expect(fresh.getByTestId("lesson-lock-reason")).toContainText(`Pass '${LESSON_1_TITLE}' (>= 75%)`);
      await expect(rail(fresh).getByRole("button", { name: "Mastery Test (locked)" })).toBeDisabled();
      await expect(fresh.getByRole("link", { name: "Back to your course journey" })).toHaveAttribute("href", "/learn");
      await expect(rail(fresh).locator("[data-cta]")).toHaveCount(0);
      expect(turns).toEqual([]);
    });
  });

  test("2. Course 1 Lesson 1 welcomes itself: a streamed greeting and a colorful, clickable concept map", async () => {
    const welcome = nextTurn(page, "welcome_lesson");
    await shown(page, "journey-primary-cta").click();
    await expect(page).toHaveURL(new RegExp(`/learn/accounting\\?lesson=${LESSON_1}$`));
    await expect(thread(page).getByRole("heading", { name: `Step 1 of 4: ${STEP_TITLES[0]}` })).toBeVisible();
    await settled(page);
    // No Start click: the one turn so far is the welcome the page asked for by itself.
    expect(turnActions).toEqual(["welcome_lesson"]);

    // The greeting came as a stream: many answer_delta frames, all before the final answer, and no adaptation.
    const events = await sseEvents(await welcome);
    const deltas = events.filter((event) => event === "answer_delta").length;
    expect(deltas).toBeGreaterThan(10);
    expect(events.lastIndexOf("answer_delta")).toBeLessThan(events.indexOf("answer"));
    expect(events).not.toContain("adaptive_widget");
    expect(events.at(-1)).toBe("done");

    await expect(thread(page)).toContainText("Welcome to Accounting");
    await expect(thread(page)).toContainText(`Lesson 1: ${LESSON_1_TITLE}`);
    await expect(thread(page).getByRole("button", { name: /\d+\/\d+ sources →/ })).toBeVisible();
    await expect(shown(page, "key-takeaway")).toBeVisible();
    await expect(shown(page, "streaming-answer")).toHaveCount(0);
    await expect(shown(page, "lesson-objective")).toBeVisible();
    await expect(shown(page, "experiment-banner")).toBeVisible();
    await expect(rail(page).getByRole("button", { name: /^Step 1: / })).toHaveAttribute("aria-current", "step");
    await expect(rail(page).getByRole("button", { name: "Mastery Test (locked)" })).toBeDisabled();
    await expect(shown(page, "lesson-locked")).toHaveCount(0);
    // The journey map left behind stays what it was (Next keeps it mounted, hidden): one studio in the document.
    await expect(page.locator('nav[aria-label="Lesson steps"]')).toHaveCount(1);

    // The widget: a concept map whose cards are buttons, in more than one role (each role has its own colour).
    const map = seen(page, '[data-widget="ConceptBreakdownMap"]');
    await expect(map).toBeVisible();
    await expect(map.locator('[data-chart="concept-map"]')).toBeVisible();
    await expect(shown(page, "adaptive-widget-badge")).toHaveCount(0);
    const cards = map.getByRole("group", { name: "Concept cards" }).getByRole("button");
    const names = await cards.evaluateAll((items) => items.map((item) => item.getAttribute("aria-label") ?? ""));
    expect(names.length).toBeGreaterThanOrEqual(3);
    const roles = new Set(names.map((name) => /\(([a-z ]+)\)$/.exec(name)?.[1]));
    expect(roles.size).toBeGreaterThanOrEqual(2);

    // The studio fits a phone as well as the desktop, and the map is still there in the dark theme.
    await expectFitsBothViewports(page, "the lesson studio");
    await switchTheme(page, "dark");
    await expect(map.locator('[data-chart="concept-map"]')).toBeVisible();
    await expectFitsBothViewports(page, "the lesson studio in the dark theme");
    await switchTheme(page, "light");

    // Clicking a card explains it, and Share with Tutor sends what the learner found.
    await cards.first().click();
    await expect(cards.first()).toHaveAttribute("aria-pressed", "true");
    await expect(map.getByTestId("concept-detail")).not.toBeEmpty();
    const summary = seen(page, "[data-interaction-summary]");
    await expect(summary).not.toBeEmpty();
    const shared = ((await summary.textContent()) ?? "").trim();
    await page.getByRole("button", { name: /Share with Tutor/ }).click();
    await expect(thread(page).getByRole("heading", { name: shared })).toBeVisible();
    await expect(page.getByText("What your experiment shows:")).toBeVisible();
    await settled(page);
    expect(turnActions.at(-1)).toBe("widget_interaction");
    await expect(rail(page).getByRole("button", { name: /^Step 1: / })).toHaveAttribute("data-step-status", "interacted");
  });

  test("3. \"I don't understand\" makes the tutor adapt: a simpler visual under the Adapted Visual Breakdown pill, and a different one when asked again", async () => {
    await expect(shown(page, "adaptive-widget-badge")).toHaveCount(0);
    const confused = shown(page, "still-confused-btn");
    await expect(confused).toHaveAccessibleName(/I don't understand — show a simpler visual/);
    await expect(confused).toBeEnabled();

    const turn = nextTurn(page, "still_confused");
    await confused.click();
    await expect(thread(page).getByRole("heading", { name: `I don't understand: ${STEP_TITLES[0]}` })).toBeVisible();
    await settled(page);
    expect(turnActions.at(-1)).toBe("still_confused");

    // The server said it adapted (adaptive_widget, before the widgets), and streamed the simpler explanation.
    const frames = await sseFrames(await turn);
    const events = frames.map((frame) => frame.event);
    expect(events).toContain("adaptive_widget");
    const first = adaptation(frames);
    expect(first).toMatchObject({ widget: "FormulaBreakdownCard", previous_widget: "ConceptBreakdownMap" });
    expect(events.filter((event) => event === "answer_delta").length).toBeGreaterThan(10);
    expect(events.indexOf("answer")).toBeLessThan(events.indexOf("adaptive_widget"));

    // A formula breakdown takes the concept map's place, and the pill says why.
    const badge = shown(page, "adaptive-widget-badge");
    await expect(badge).toBeVisible();
    await expect(badge).toContainText("Adapted Visual Breakdown");
    await expect(badge).toContainText(`“${STEP_TITLES[0]}”`);
    await expect(badge).toHaveAttribute("data-simplification-angle", "formula_parts");
    const simpler = seen(page, '[data-widget="FormulaBreakdownCard"]');
    await expect(simpler).toBeVisible();
    await expect(seen(page, '[data-widget="ConceptBreakdownMap"]')).toHaveCount(0);
    await expect(thread(page)).toContainText("No worries");

    // Still confused: the second press tells the server what the learner has already seen on this step, and the
    // tutor brings a visual that is neither the step's own nor the one it has just tried.
    const again = shown(page, "still-confused-btn");
    await expect(again).toBeEnabled();
    const secondTurn = nextTurn(page, "still_confused");
    await again.click();
    const secondResponse = await secondTurn;
    await settled(page);
    expect(turnActions.slice(-2)).toEqual(["still_confused", "still_confused"]);
    const asked = secondResponse.request().postDataJSON() as { shown_widgets?: string[] | null };
    expect(asked.shown_widgets).toEqual(expect.arrayContaining(["ConceptBreakdownMap", "FormulaBreakdownCard"]));

    const second = adaptation(await sseFrames(secondResponse));
    expect(["ConceptBreakdownMap", "FormulaBreakdownCard"]).not.toContain(second.widget);
    expect(second.previous_widget).toBe("FormulaBreakdownCard");
    expect(second.simplification_angle).not.toBe(first.simplification_angle);
    await expect(badge).toBeVisible();
    await expect(badge).toContainText("Adapted Visual Breakdown");
    await expect(badge).toHaveAttribute("data-simplification-angle", second.simplification_angle);
    await expect(seen(page, `[data-widget="${second.widget}"]`)).toBeVisible();
    await expect(seen(page, '[data-widget="FormulaBreakdownCard"]')).toHaveCount(0);
    await expect(seen(page, '[data-widget="ConceptBreakdownMap"]')).toHaveCount(0);
    await expectFitsBothViewports(page, "the adapted visual");
    // Being confused moves nothing: the step is where the experiment left it.
    await expect(rail(page).getByRole("button", { name: /^Step 1: / })).toHaveAttribute("data-step-status", "interacted");
    await expect(rail(page).getByRole("button", { name: /^Step 1: / })).toHaveAttribute("aria-current", "step");
  });

  test("4. every concept, a failed Mastery Test and its remediation, then a passed retake: Lesson 1 mastered, Lesson 2 open", async () => {
    for (const index of [1, 2, 3]) {
      await rail(page).getByRole("button", { name: "Next Concept" }).click();
      await expect(
        thread(page).getByRole("heading", { name: `Step ${index + 1} of 4: ${STEP_TITLES[index]}` }),
      ).toBeVisible();
      await settled(page);
      await expect(rail(page).getByRole("button", { name: new RegExp(`^Step ${index}: `) })).toHaveAttribute(
        "data-step-status",
        "completed",
      );
    }
    // A step the learner is not confused about shows its own widget again, with no pill.
    await expect(shown(page, "adaptive-widget-badge")).toHaveCount(0);

    await rail(page).getByRole("button", { name: "Start Mastery Test" }).click();
    await expect(page.getByRole("form", { name: /Mastery Test$/ })).toBeVisible();
    await expect(rail(page).getByRole("button", { name: "Mastery Test (unlocked)" })).toHaveAttribute("aria-current", "step");

    // Failed: no celebration, the weak concepts to review, and Lesson 2 stays locked.
    await answerTest(page, WRONG);
    const review = page.getByRole("region", { name: "Mastery result" });
    await expect(review).toHaveAttribute("data-mastery", "review");
    await expect(review).toContainText("the pass mark is 75%");
    await expect(shown(page, "course-completion-modal")).toHaveCount(0);

    await review.getByRole("button", { name: `Review concept: ${STEP_TITLES[0]}` }).click();
    await expect(thread(page).getByRole("heading", { name: `Review Step 1 of 4: ${STEP_TITLES[0]}` })).toBeVisible();
    await settled(page);
    expect(turnActions.at(-1)).toBe("remediate");
    await expect(page.getByRole("form", { name: /Mastery Test$/ })).toHaveCount(0);
    await expect(rail(page).getByRole("button", { name: /^Step 1: / })).toHaveAttribute("aria-current", "step");

    // Passed: the grade route stores the mastery itself, before it answers. The browser saves nothing afterwards
    // (every progress save that carries the mastery is recorded here, and there must be none).
    const masterySaves: string[] = [];
    const recordMasterySave = (request: Request) => {
      if (request.method() !== "POST" || new URL(request.url()).pathname !== PROGRESS_API) return;
      const body = request.postDataJSON() as { state?: { lessons?: Record<string, { mastered?: boolean }> } } | null;
      if (body?.state?.lessons?.[LESSON_1]?.mastered === true) masterySaves.push(request.url());
    };
    page.on("request", recordMasterySave);
    const graded = page.waitForResponse(
      (response) => response.request().method() === "POST" && new URL(response.url()).pathname === GRADE_API,
    );
    await rail(page).getByRole("button", { name: "Retake Mastery Test" }).click();
    await answerTest(page, RIGHT);
    const grade = await graded;
    expect(grade.status()).toBe(200);
    expect(await grade.json()).toMatchObject({
      persisted: true,
      next_lesson_id: LESSON_2,
      result: { passed: true, score: 1 },
      journey: { mastered_lessons: 1 },
      updated_state: { lessons: { [LESSON_1]: { mastered: true, best_score: 1, attempts: 2 } } },
    });
    // The store has it the moment the grade is answered.
    expect(await (await context.request.get(JOURNEY_API)).json()).toMatchObject({
      persisted: true,
      storage_backend: "sqlite",
      journey: { mastered_lessons: 1 },
      state: { lessons: { [LESSON_1]: { mastered: true, best_score: 1, attempts: 2 } } },
    });

    // The celebration: the score, the lesson it unlocked, and the way on under the keyboard.
    const celebration = shown(page, "course-completion-modal");
    await expect(celebration).toBeVisible();
    await expect(celebration).toHaveAttribute("data-kind", "lesson");
    await expect(celebration.getByTestId("completion-score")).toHaveText("100%");
    await expect(celebration.getByTestId("completion-next")).toContainText(`Lesson 2: ${LESSON_2_TITLE}`);
    await expect(celebration.getByRole("button", { name: "Next Lesson →" })).toBeFocused();
    await celebration.getByRole("button", { name: "Close" }).click();
    await expect(celebration).toHaveCount(0);

    const passed = page.getByRole("region", { name: "Mastery result" });
    await expect(passed).toHaveAttribute("data-mastery", "passed");
    await expect(passed).toContainText("Lesson mastered");
    await expect(rail(page).getByRole("button", { name: "Mastery Test (mastered)" })).toBeVisible();

    // A hard reload straight away, with no wait for any save: the browser sent none, and the lesson is still
    // mastered, with no second celebration and nothing new asked of the tutor.
    expect(masterySaves, "the browser saved the mastery itself").toEqual([]);
    page.off("request", recordMasterySave);
    const turnsBeforeReload = turnActions.length;
    await page.reload();
    await expect(rail(page).getByRole("button", { name: "Mastery Test (mastered)" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Lesson overview" })).toContainText("Mastered 100%");
    await expect(shown(page, "course-completion-modal")).toHaveCount(0);
    expect(turnActions.length).toBe(turnsBeforeReload);

    // On the journey map: Lesson 1 mastered, Lesson 2 open, the rest as locked as before.
    await page.getByRole("link", { name: "Your course journey", exact: true }).click();
    await expect(page).toHaveURL(/\/learn$/);
    await expectLessonOneMastered(page);
    await expect(journeyList(page).getByTestId(`journey-lesson-${LESSON_2}`).getByRole("link")).toBeVisible();
  });

  test("5. a reload and a brand-new browser find Lesson 1 mastered and Lesson 2 open: the backend's store kept them", async () => {
    // The store itself, asked directly.
    const journey = await context.request.get(JOURNEY_API);
    expect(await journey.json()).toMatchObject({
      persisted: true,
      storage_backend: "sqlite",
      journey: { mastered_lessons: 1, unlock_all_mode: false },
      state: { lessons: { [LESSON_1]: { mastered: true, best_score: 1, attempts: 2 } } },
    });

    await page.reload();
    await expectLessonOneMastered(page);

    // A browser with nothing of its own: what it shows can only have come from the backend.
    await inNewBrowser(async (fresh, turns) => {
      await fresh.goto("/learn");
      await expectLessonOneMastered(fresh);

      // The mastered lesson opens on its overview there too: no second welcome, no second celebration.
      await fresh.goto(LESSON_1_URL);
      await expect(rail(fresh).getByRole("button", { name: "Mastery Test (mastered)" })).toBeVisible();
      await expect(fresh.getByRole("region", { name: "Lesson overview" })).toContainText("Mastered 100%");
      await expect(fresh.getByTestId("course-completion-modal")).toHaveCount(0);
      expect(turns).toEqual([]);
    });
  });

  test("6. Unlock All opens Course 7 at once, and the backend keeps the preference", async () => {
    const courses = await journeyReady(page);
    const lifeCycle = courses.getByTestId("journey-course-corporate-life-cycle");
    await expect(lifeCycle).toContainText("The Corporate Life Cycle");
    await expect(lifeCycle).toHaveAttribute("data-locked", "true");

    const unlockAll = unlockAllSwitch(page);
    await expect(unlockAll).toHaveAttribute("data-testid", "unlock-all-toggle");
    await expect(unlockAll).toHaveAttribute("aria-checked", "false");
    const saved = page.waitForResponse(
      (response) => response.request().method() === "POST" && new URL(response.url()).pathname === PREFERENCES_API,
    );
    await unlockAll.click();
    await expect(unlockAll).toHaveAttribute("aria-checked", "true");
    await expect(lifeCycle).toHaveAttribute("data-locked", "false");
    for (const [slug] of COURSES) {
      await expect(courses.getByTestId(`journey-course-${slug}`)).toHaveAttribute("data-locked", "false");
    }
    await expect(courses.locator('[data-testid^="journey-lesson-"][data-locked="true"]')).toHaveCount(0);
    await expect(courses.locator('[data-testid^="journey-lesson-"][data-locked="false"]')).toHaveCount(45);

    const preference = await saved;
    expect(preference.request().postDataJSON()).toMatchObject({ unlock_all_mode: true });
    expect(await preference.json()).toMatchObject({ persisted: true, journey: { unlock_all_mode: true } });

    // Kept: after a reload the switch is on, every course is open, and the mastery is still there.
    await page.reload();
    await journeyReady(page);
    await expect(unlockAllSwitch(page)).toHaveAttribute("aria-checked", "true");
    await expect(journeyList(page).getByTestId("journey-course-corporate-life-cycle")).toHaveAttribute("data-locked", "false");
    await expect(journeyList(page).getByTestId(`journey-lesson-${LESSON_1}`)).toHaveAttribute("data-mastered", "true");
    await expect(shown(page, "journey-summary")).toContainText("1 of 45 lessons mastered");
  });

  test("7. with every lesson open, a later lesson's slider updates its outputs live and reaches the tutor", async () => {
    const courses = await journeyReady(page);
    // A closed course opens on its summary; the lesson is then a link into the studio.
    await courses.getByTestId("journey-toggle-foundations-of-finance").click();
    await courses.getByTestId(`journey-lesson-${SLIDER_LESSON}`).getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`/learn/foundations-of-finance\\?lesson=${SLIDER_LESSON}$`));
    await expect(thread(page).getByRole("heading", { name: `Step 1 of 4: ${SLIDER_STEP_TITLE}` })).toBeVisible();
    await settled(page);
    expect(turnActions.at(-1)).toBe("welcome_lesson");
    await expect(thread(page)).toContainText("Welcome to Foundations of Finance");
    await expect(seen(page, '[data-chart="cash-flow-timeline"]')).toBeVisible();
    await expect(shown(page, "experiment-banner")).toBeVisible();

    const total = shown(page, "timeline-total");
    const before = await total.textContent();
    await page.getByRole("slider", { name: "Discount rate" }).fill("14");
    await expect(total).not.toHaveText(before ?? "");
    await expect(total).toContainText("vs. lesson");
    const summary = seen(page, "[data-interaction-summary]");
    await expect(summary).toContainText("14");
    const shared = ((await summary.textContent()) ?? "").trim();

    // The share starts a tutor turn at once, whose fresh widget takes the stage (the brief "Sent to tutor" state
    // is covered by the widget tests); the new turn is headed by the learner's experiment, then the reply follows.
    await page.getByRole("button", { name: /Share with Tutor/ }).click();
    await expect(thread(page).getByRole("heading", { name: shared })).toBeVisible();
    await expect(page.getByText("What your experiment shows:")).toBeVisible();
    await settled(page);
    expect(turnActions.at(-1)).toBe("widget_interaction");
    await expect(rail(page).getByRole("button", { name: /^Step 1: / })).toHaveAttribute("data-step-status", "interacted");
    await expect(shown(page, "experiment-banner")).toHaveCount(0);
  });
});

test("8. progress exports and imports as JSON, and Open Q&A still streams grounded answers with sources", async ({ page }) => {
  const browserErrors: string[] = [];
  watchErrors(page, browserErrors);
  await page.goto(SLIDER_LESSON_URL);
  await expect(rail(page)).toBeVisible();

  await page.getByRole("button", { name: "Course syllabus" }).click();
  const syllabus = page.getByRole("complementary", { name: "Course syllabus" });

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    syllabus.getByRole("button", { name: "Export progress" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^diversified-progress-\d{4}-\d{2}-\d{2}\.json$/);
  const exported = JSON.parse(await readFile((await download.path()) ?? "", "utf-8"));
  expect(exported).toMatchObject({ format: "diversified-progress", version: 2 });

  const imported = {
    ...exported,
    progress: {
      version: 2,
      completedUnitIds: [SLIDER_LESSON],
      lastVisited: { moduleSlug: "foundations-of-finance", unitId: SLIDER_LESSON },
      lessonStates: {
        [SLIDER_LESSON]: {
          lesson_id: SLIDER_LESSON,
          status: "passed",
          active_step_id: `${SLIDER_LESSON}--exam`,
          steps: {},
          exam_unlocked: true,
          attempts: 1,
          best_score: 0.9,
          last_score: 0.9,
          mastered: true,
          remediation_step_ids: [],
          remediation_summary: "",
        },
      },
    },
  };
  const input = syllabus.getByLabel("Import progress");
  await input.setInputFiles({ name: "broken.json", mimeType: "application/json", buffer: Buffer.from("{ nope") });
  await expect(syllabus.getByRole("alert")).toContainText("not valid JSON");
  await input.setInputFiles({
    name: "progress.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(imported)),
  });
  await expect(syllabus.getByRole("status")).toContainText("Imported 1 completed lesson and 1 lesson state.");
  await expect(syllabus.getByText("Mastered 90%")).toBeVisible();
  await page.getByRole("button", { name: "Close syllabus" }).click();

  await page.getByRole("tab", { name: "Open Q&A" }).click();
  await expect(rail(page)).toHaveCount(0);
  const composer = page.getByRole("form", { name: "Ask a question" });
  await composer.getByRole("textbox").fill("How do you estimate the cost of capital?");
  await composer.getByRole("textbox").press("Enter");

  await expect(thread(page).getByRole("heading", { name: "How do you estimate the cost of capital?" })).toBeVisible();
  const sources = thread(page).getByRole("button", { name: /\d+\/\d+ sources →/ });
  await expect(sources).toBeVisible();
  await sources.click();
  await expect(page.locator("#evidence-drawer")).toBeVisible();
  expect(browserErrors, "the browser reported an error").toEqual([]);
});
