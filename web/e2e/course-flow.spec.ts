import { readFile } from "node:fs/promises";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

// Offline end-to-end lesson flow (SPEC M8). The backend runs with RAGBOT_OFFLINE=1: its tutor, widget and
// assessment models are deterministic, so the mastery test for this lesson is the same on every run and on a
// retake. Its answer key, from the course catalog's key takeaways (q1-q4, one per concept step) and the post-class
// bank (q5, session 10: $100 in stocks for 20 years at 8% with 2% inflation, in real terms):
//   q1 "slightly", q2 "investments", q3 "potentially", q4 "stockholders", q5 "$314".

// Course 3 (Foundations of Finance), Lesson 5: a CashFlowTimelineChart opens it and a ConceptQuizCard closes it.
const LESSON = "fin-05-equity-and-option-basics";
const LESSON_URL = `/learn/foundations-of-finance?lesson=${LESSON}`;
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

/** Waits until the tutor turn has finished streaming: the rail's call to action is enabled again. */
async function settled(page: Page) {
  await expect(page.locator("[data-cta]")).toBeEnabled();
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

  test.beforeAll(async ({ browser }, testInfo) => {
    context = await browser.newContext({ ...testInfo.project.use, baseURL: testInfo.project.use.baseURL });
    page = await context.newPage();
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("1. the landing page opens a Foundations of Finance lesson on its Lesson Flow rail", async () => {
    await page.goto("/");
    await page.getByRole("tablist", { name: "Curriculum tracks" }).getByRole("tab", { name: /Foundations/ }).click();
    const lessons = page.getByRole("list", { name: "Foundations of Finance lessons" });
    await lessons.getByRole("link", { name: /Equity Valuation & Option Thinking Basics/ }).click();

    await expect(page).toHaveURL(new RegExp(`/learn/foundations-of-finance\\?lesson=${LESSON}$`));
    await expect(rail(page)).toBeVisible();
    for (const [index, title] of STEP_TITLES.entries()) {
      await expect(rail(page).getByRole("button", { name: `Step ${index + 1}: ${title} (locked)` })).toBeVisible();
    }
    await expect(rail(page).getByRole("button", { name: "Mastery Test (locked)" })).toBeDisabled();
    await expect(page.getByRole("tab", { name: "Lesson Flow", selected: true })).toBeVisible();
  });

  test("2. concept step 1 streams a grounded explanation and its colorful SVG widget", async () => {
    await rail(page).getByRole("button", { name: "Start Lesson" }).click();
    await expect(thread(page).getByRole("heading", { name: `Step 1 of 4: ${STEP_TITLES[0]}` })).toBeVisible();
    await settled(page);

    await expect(thread(page)).toContainText("dividend discount model");
    await expect(thread(page).getByRole("button", { name: /\d+\/\d+ sources →/ })).toBeVisible();
    await expect(page.getByTestId("key-takeaway")).toBeVisible();

    await expect(page.locator('[data-chart="cash-flow-timeline"]')).toBeVisible();
    await expect(page.getByTestId("experiment-banner")).toBeVisible();
    await expect(page.getByTestId("lesson-objective")).toContainText("present value of its expected dividends");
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

  test("4. advancing through every concept unlocks the Mastery Test and generates it", async () => {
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

  test("5. a failed test sends the learner back to the weak concept; a passed retake persists across a reload", async () => {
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
    const passed = page.getByRole("region", { name: "Mastery result" });
    await expect(passed).toHaveAttribute("data-mastery", "passed");
    await expect(passed).toContainText("Lesson mastered");
    await expect(passed.getByRole("img", { name: "Score 100%, pass mark 75%: passed" })).toBeVisible();

    await page.reload();
    await expect(rail(page).getByRole("button", { name: "Mastery Test (mastered)" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Lesson overview" })).toContainText("Mastered 100%");
    const saved = await page.evaluate(() => window.localStorage.getItem("diversified-progress-v2"));
    expect(JSON.parse(saved ?? "{}").lessonStates?.[LESSON]).toMatchObject({ mastered: true, best_score: 1 });
  });
});

test("6. progress exports and imports as JSON, and Open Q&A still streams grounded answers with sources", async ({ page }) => {
  await page.goto(LESSON_URL);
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
