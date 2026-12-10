import { readFile } from "node:fs/promises";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

// Offline end-to-end lesson flow (SPEC M8; v2 SPEC 9). The backend runs with RAGBOT_OFFLINE=1: its tutor, widget
// and assessment models are deterministic, so the mastery test for this lesson is the same on every run and on a
// retake. Its answer key, from the course catalog's key takeaways (q1-q4, one per concept step) and the post-class
// bank (q5, session 10: $100 in stocks for 20 years at 8% with 2% inflation, in real terms):
//   q1 "slightly", q2 "investments", q3 "potentially", q4 "stockholders", q5 "$314".
// The backend keeps no progress here (no RAGBOT_STATE_DB), so the learner's journey follows this browser's state.

// Course 3 (Foundations of Finance), Lesson 5: a CashFlowTimelineChart opens it and a ConceptQuizCard closes it.
// A new learner finds it locked (the journey opens Course 1 Lesson 1 only), so the flow turns Unlock All on first.
const LESSON = "fin-05-equity-and-option-basics";
const LESSON_URL = `/learn/foundations-of-finance?lesson=${LESSON}`;
/** The 7 courses in journey order. */
const COURSES = [
  "accounting",
  "statistics",
  "foundations-of-finance",
  "corporate-finance",
  "valuation",
  "investment-philosophies",
  "corporate-life-cycle",
];
const STEP_TITLES = [
  "Dividend Discount Intuition",
  "Earnings Growth & Intrinsic Value",
  "Calls, Puts & Asymmetric Upside",
  "Equity as an Option",
];
/** One answer per question, in order: an option's text (all five are multiple choice). */
type Answers = [string, string, string, string, string];
const WRONG: Answers = ["investments", "dividend", "stable-growth", "intrinsic", "$321"];
const RIGHT: Answers = ["slightly", "investments", "potentially", "stockholders", "$314"];

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function rail(page: Page): Locator {
  return page.getByRole("navigation", { name: "Lesson steps" });
}

/** The tutor thread (the Sources pane repeats each turn's heading, so turn headings are looked up here). */
function thread(page: Page): Locator {
  return page.getByRole("main", { name: "Conversation" });
}

/**
 * The journey list of the page in view. Next keeps the pages the learner came from in the document, hidden
 * (cacheComponents), and the landing page's curriculum board carries the same journey test ids as /learn: a
 * lookup by role skips the hidden one, and the course, lesson and toggle ids are then looked up inside it.
 */
function journeyList(page: Page): Locator {
  return page.getByRole("list", { name: "Courses in order" });
}

/** The Unlock All switch of the page in view (`data-testid="unlock-all-toggle"`). */
function unlockAllSwitch(page: Page): Locator {
  return page.getByRole("switch", { name: "Unlock All / Jump Ahead" });
}

/** A test id on the page in view only (see journeyList). */
function shown(page: Page, testId: string): Locator {
  return page.locator(`[data-testid="${testId}"]:visible`);
}

/** Waits until the tutor turn has finished streaming: the rail's call to action is enabled again. */
async function settled(page: Page) {
  await expect(rail(page).locator("[data-cta]")).toBeEnabled();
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

test.describe("Lesson Flow, from the landing page to mastery", () => {
  test.describe.configure({ mode: "serial" });

  let context: BrowserContext;
  let page: Page;
  /** The action of every lesson turn the browser asked for, in order. */
  const turnActions: string[] = [];

  test.beforeAll(async ({ browser }, testInfo) => {
    context = await browser.newContext({ ...testInfo.project.use, baseURL: testInfo.project.use.baseURL });
    page = await context.newPage();
    page.on("request", (request) => {
      if (request.method() !== "POST") return;
      if (!/\/api\/rag\/api\/course\/lessons\/[^/]+\/turn$/.test(new URL(request.url()).pathname)) return;
      turnActions.push(String((request.postDataJSON() as { action?: unknown } | null)?.action));
    });
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("1. the landing page leads to the 7-class journey map, where Unlock All opens a later lesson", async () => {
    await page.goto("/");
    await page.getByRole("link", { name: "Open the journey map" }).click();
    await expect(page).toHaveURL(/\/learn$/);
    await expect(page.getByRole("heading", { level: 1, name: "Your course journey" })).toBeVisible();

    // The server's journey for a new learner: 7 courses in order, only the first open.
    const courses = journeyList(page);
    await expect(courses).toHaveAttribute("data-journey", "ready");
    const courseItems = courses.locator('[data-testid^="journey-course-"]');
    await expect(courseItems).toHaveCount(7);
    expect(await courseItems.evaluateAll((items) => items.map((item) => item.getAttribute("data-testid")))).toEqual(
      COURSES.map((slug) => `journey-course-${slug}`),
    );
    await expect(courses.getByTestId("journey-course-accounting")).toHaveAttribute("data-locked", "false");
    await expect(courses.getByTestId("journey-course-statistics")).toHaveAttribute("data-locked", "true");
    await expect(courses.getByTestId("journey-lesson-acc-01-financial-statements-overview")).toHaveAttribute(
      "data-locked",
      "false",
    );
    await expect(courses.getByTestId("journey-lesson-acc-02-income-statement")).toHaveAttribute("data-locked", "true");
    await expect(shown(page, "journey-summary")).toContainText("0 of 45 lessons mastered");
    await expect(shown(page, "journey-primary-cta")).toContainText("Start Course 1: Accounting");
    const lesson = courses.getByTestId(`journey-lesson-${LESSON}`);
    await expect(lesson).toHaveAttribute("data-locked", "true");

    // Unlock All opens every course and lesson at once, from the server's answer.
    const unlockAll = unlockAllSwitch(page);
    await expect(unlockAll).toHaveAttribute("data-testid", "unlock-all-toggle");
    await expect(unlockAll).toHaveAttribute("aria-checked", "false");
    await unlockAll.click();
    await expect(unlockAll).toHaveAttribute("aria-checked", "true");
    for (const slug of COURSES) {
      await expect(courses.getByTestId(`journey-course-${slug}`)).toHaveAttribute("data-locked", "false");
    }
    await expect(courses.locator('[data-testid^="journey-lesson-"][data-locked="true"]')).toHaveCount(0);
    await expect(courses.locator('[data-testid^="journey-lesson-"][data-locked="false"]')).toHaveCount(45);

    // A closed course opens on its summary; the lesson is then a link into the studio.
    await courses.getByTestId("journey-toggle-foundations-of-finance").click();
    await lesson.getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`/learn/foundations-of-finance\\?lesson=${LESSON}$`));
    await expect(rail(page)).toBeVisible();
    await expect(page.getByRole("tab", { name: "Lesson Flow", selected: true })).toBeVisible();
  });

  test("2. the lesson welcomes itself: a grounded greeting and its colorful SVG widget, with no Start click", async () => {
    await expect(thread(page).getByRole("heading", { name: `Step 1 of 4: ${STEP_TITLES[0]}` })).toBeVisible();
    await settled(page);
    expect(turnActions).toEqual(["welcome_lesson"]);

    await expect(thread(page)).toContainText("Welcome to Foundations of Finance");
    await expect(thread(page).getByRole("button", { name: /\d+\/\d+ sources →/ })).toBeVisible();
    await expect(page.getByTestId("key-takeaway")).toBeVisible();
    await expect(page.getByTestId("streaming-answer")).toHaveCount(0);

    await expect(page.locator('[data-chart="cash-flow-timeline"]')).toBeVisible();
    await expect(page.getByTestId("experiment-banner")).toBeVisible();
    await expect(page.getByTestId("lesson-objective")).toContainText("present value of its expected dividends");
    await expect(rail(page).getByRole("button", { name: /^Step 1: / })).toHaveAttribute("aria-current", "step");
    await expect(rail(page).getByRole("button", { name: "Mastery Test (locked)" })).toBeDisabled();
    await expect(page.getByTestId("lesson-locked")).toHaveCount(0);
    // The journey map left behind stays what it was (Next keeps it mounted, hidden): one studio in the document.
    await expect(page.locator('nav[aria-label="Lesson steps"]')).toHaveCount(1);
  });

  test("3. a slider move updates the outputs live, and Share with Tutor gets a reply about it", async () => {
    const total = page.getByTestId("timeline-total");
    const before = await total.textContent();
    await page.getByRole("slider", { name: "Discount rate" }).fill("14");

    await expect(total).not.toHaveText(before ?? "");
    await expect(total).toContainText("vs. lesson");
    const summary = page.locator("[data-interaction-summary]");
    await expect(summary).toContainText("14");
    const shared = (await summary.textContent()) ?? "";

    // The share starts a tutor turn at once, whose fresh widget takes the stage (the brief "Sent to tutor" state
    // is covered by the widget tests); the new turn is headed by the learner's experiment, then the reply follows.
    await page.getByRole("button", { name: /Share with Tutor/ }).click();
    await expect(thread(page).getByRole("heading", { name: shared.trim() })).toBeVisible();
    await expect(page.getByText("What your experiment shows:")).toBeVisible();
    await settled(page);
    await expect(rail(page).getByRole("button", { name: /^Step 1: / })).toHaveAttribute("data-step-status", "interacted");
    await expect(page.getByTestId("experiment-banner")).toHaveCount(0);
  });

  test("4. \"I don't understand\" swaps in a simpler visual under the Adapted Visual Breakdown pill", async () => {
    await expect(page.getByTestId("adaptive-widget-badge")).toHaveCount(0);
    const confused = page.getByTestId("still-confused-btn");
    await expect(confused).toHaveAccessibleName(/I don't understand — show a simpler visual/);
    await expect(confused).toBeEnabled();
    await confused.click();

    await expect(thread(page).getByRole("heading", { name: `I don't understand: ${STEP_TITLES[0]}` })).toBeVisible();
    await settled(page);
    expect(turnActions.at(-1)).toBe("still_confused");

    // The tutor adapted: a growth chart takes the time line's place, and the pill says why.
    const badge = page.getByTestId("adaptive-widget-badge");
    await expect(badge).toBeVisible();
    await expect(badge).toContainText("Adapted Visual Breakdown");
    await expect(badge).toContainText("growth chart");
    await expect(page.locator('[data-chart="compound-growth"]')).toBeVisible();
    await expect(page.locator('[data-chart="cash-flow-timeline"]:visible')).toHaveCount(0);
    // Being confused moves nothing: the step is where the experiment left it.
    await expect(rail(page).getByRole("button", { name: /^Step 1: / })).toHaveAttribute("data-step-status", "interacted");
  });

  test("5. advancing through every concept unlocks the Mastery Test and generates it", async () => {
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
    // The last concept is a ConceptQuizCard, whose explanation is a click away.
    const widgets = page.getByRole("region", { name: "Rendered A2UI widgets" });
    await expect(widgets.getByRole("button", { name: "Show explanation" })).toBeVisible();

    await rail(page).getByRole("button", { name: "Start Mastery Test" }).click();
    await expect(page.getByRole("form", { name: /Mastery Test$/ })).toBeVisible();
    await expect(rail(page).getByRole("button", { name: "Mastery Test (unlocked)" })).toHaveAttribute("aria-current", "step");
  });

  test("6. a failed test sends the learner back to the weak concept; a passed retake is celebrated and persists across a reload", async () => {
    await answerTest(page, WRONG);
    const review = page.getByRole("region", { name: "Mastery result" });
    await expect(review).toHaveAttribute("data-mastery", "review");
    await expect(review).toContainText("the pass mark is 75%");

    await review.getByRole("button", { name: `Review concept: ${STEP_TITLES[0]}` }).click();
    await expect(thread(page).getByRole("heading", { name: `Review Step 1 of 4: ${STEP_TITLES[0]}` })).toBeVisible();
    await settled(page);
    await expect(page.getByRole("form", { name: /Mastery Test$/ })).toHaveCount(0);
    await expect(rail(page).getByRole("button", { name: /^Step 1: / })).toHaveAttribute("aria-current", "step");

    await rail(page).getByRole("button", { name: "Retake Mastery Test" }).click();
    await answerTest(page, RIGHT);

    // The celebration: the score, the lesson it unlocked, and the way on under the keyboard.
    const celebration = page.getByTestId("course-completion-modal");
    await expect(celebration).toBeVisible();
    await expect(celebration).toHaveAttribute("data-kind", "lesson");
    await expect(celebration.getByTestId("completion-score")).toHaveText("100%");
    await expect(celebration.getByTestId("completion-next")).toContainText("Lesson 6:");
    await expect(celebration.getByRole("button", { name: "Next Lesson →" })).toBeFocused();
    await celebration.getByRole("button", { name: "Close" }).click();
    await expect(celebration).toHaveCount(0);

    const passed = page.getByRole("region", { name: "Mastery result" });
    await expect(passed).toHaveAttribute("data-mastery", "passed");
    await expect(passed).toContainText("Lesson mastered");
    await expect(passed.getByRole("img", { name: "Score 100%, pass mark 75%: passed" })).toBeVisible();

    // A mastered lesson does not welcome itself again: the reload shows its overview, and no celebration.
    const turnsBeforeReload = turnActions.length;
    await page.reload();
    await expect(rail(page).getByRole("button", { name: "Mastery Test (mastered)" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Lesson overview" })).toContainText("Mastered 100%");
    await expect(page.getByTestId("course-completion-modal")).toHaveCount(0);
    const saved = JSON.parse(
      (await page.evaluate(() => window.localStorage.getItem("diversified-progress-v2"))) ?? "{}",
    );
    expect(saved.lessonStates?.[LESSON]).toMatchObject({ mastered: true, best_score: 1 });
    expect(saved.unlockAllMode).toBe(true);
    expect(turnActions).toHaveLength(turnsBeforeReload);

    // The journey map follows: the lesson is mastered there, and Unlock All is still on.
    await page.getByRole("link", { name: "Your course journey", exact: true }).click();
    await expect(page).toHaveURL(/\/learn$/);
    await expect(journeyList(page)).toHaveAttribute("data-journey", "ready");
    await expect(journeyList(page).getByTestId(`journey-lesson-${LESSON}`)).toHaveAttribute("data-mastered", "true");
    await expect(shown(page, "journey-summary")).toContainText("1 of 45 lessons mastered");
    await expect(unlockAllSwitch(page)).toHaveAttribute("aria-checked", "true");
    await expect(shown(page, "journey-primary-cta")).toContainText("Continue: Lesson");
  });
});

test("7. a locked lesson says why; progress exports and imports as JSON; Open Q&A still streams grounded answers", async ({ page }) => {
  // A new learner on a later lesson's URL: the journey keeps it locked, and nothing is asked of the tutor.
  await page.goto(LESSON_URL);
  await expect(page.getByTestId("lesson-locked")).toBeVisible();
  await expect(page.getByTestId("lesson-lock-reason")).toContainText("Unlock All");
  await expect(rail(page).getByRole("button", { name: "Mastery Test (locked)" })).toBeDisabled();
  await expect(page.getByRole("link", { name: "Back to your course journey" })).toHaveAttribute("href", "/learn");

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
      completedUnitIds: [LESSON],
      lastVisited: { moduleSlug: "foundations-of-finance", unitId: LESSON },
      lessonStates: {
        [LESSON]: {
          lesson_id: LESSON,
          status: "passed",
          active_step_id: `${LESSON}--exam`,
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
});
