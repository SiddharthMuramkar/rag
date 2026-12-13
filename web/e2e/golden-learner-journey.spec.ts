import { readFile } from "node:fs/promises";
import type { BrowserContext, Page, Request, Response } from "@playwright/test";
import {
  assertCleanDiagnostics,
  assertSingleRowChrome,
  assertViewportFit,
  attachPageDiagnostics,
  closeLessonSteps,
  COURSES,
  cta,
  expect,
  GRADE_API,
  JOURNEY_API,
  journeyList,
  journeyReady,
  LESSON_1,
  LESSON_1_TITLE,
  LESSON_1_URL,
  LESSON_2,
  LESSON_2_TITLE,
  LESSON_3,
  lessonStepsNav,
  lessonWorkspaceReady,
  openLessonSteps,
  PREFERENCES_API,
  PROGRESS_API,
  resetOfflineLearner,
  seen,
  settled,
  shown,
  SIGNED_IN_URL,
  SLIDER_LESSON,
  SLIDER_STEP_TITLE,
  STEP_TITLES,
  test,
  thread,
  TURN_PATH,
  VIEWPORTS,
  type PageDiagnostics,
} from "./fixtures";

// Golden Learner Journey E2E Suite (Option A Single-Row 52px Liquid Glass Studio):
//   1. Landing (/) Hero Story interaction (chapter tabs, Compound Growth slider, Exam Check,
//      Honesty Demo) -> /learn Journey (52px Liquid Glass header, zero course codes, 7 courses
//      in order, only Course 1 Lesson 1 open, locked Lesson 2 guard).
//   2. Course 1 Lesson 1 auto-welcome: single-row 52px chrome (zero Row 2 rail), header
//      LessonStepPopover inspection & Escape focus restoration, SyllabusDrawer expanded active
//      steps, PhaseStepper disappears on done, zero UsageChip telemetry, clickable
//      ConceptBreakdownMap, Share with Tutor, and Composer submission (Enter + Send).
//   3. Single "Simpler visual" button (`still-confused-btn`), still_confused x2 verifying
//      distinct widget rotation, calm "Simpler view" badge, and zero KaTeX clipping on
//      FormulaBreakdownCard.
//   4. Conversational `[data-cta]` progression (`Continue to: ...` -> `Take Mastery Test` ->
//      Failed Mastery Test with ONLY ONE ScoreRing -> Remediation -> Passed Retake ->
//      Celebration modal -> hard reload proving immediate backend SQLite persistence).
//   5. Reload & fresh browser SQLite persistence proof.
//   6. Unlock All via quiet bottom toggle on /learn -> Course 2..7 unlocked & persisted across reload.
//   7. Later lesson slider (fin-05-equity-and-option-basics), quiet SourcesSheet (#evidence-drawer,
//      zero raw chunkId/videoId text, Escape close), Progress Export/Import inside Lesson options
//      menu, and Open Q&A single-row 52px chrome with floating header Filters popover + grounded
//      answer + SourcesSheet.

type AnswerEntry = { kind: "radio"; label: string } | { kind: "number"; value: string };
const WRONG: readonly AnswerEntry[] = [
  { kind: "radio", label: "Accountants predict next year's share prices before markets open." },
  { kind: "radio", label: "Income Statement" },
  { kind: "radio", label: "All $12,000 disappears cleanly inside today's utility bills." },
  { kind: "number", value: "999" },
];
const RIGHT: readonly AnswerEntry[] = [
  { kind: "radio", label: "Cash Flow Statement" },
  { kind: "radio", label: "Forecasting future earnings and estimating intrinsic value." },
  { kind: "radio", label: "A Liability (what the business owes) on the Balance Sheet" },
  { kind: "number", value: "27000" },
];

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function turnLesson(url: string): string | null {
  const match = TURN_PATH.exec(new URL(url).pathname);
  return match ? decodeURIComponent(match[1] ?? "") : null;
}

function nextTurn(page: Page, action: string): Promise<Response> {
  return page.waitForResponse((response) => {
    const request = response.request();
    if (request.method() !== "POST" || turnLesson(response.url()) === null) return false;
    return (request.postDataJSON() as { action?: unknown } | null)?.action === action;
  });
}

type SseFrame = { event: string; data: Record<string, unknown> };

async function sseFrames(response: Response): Promise<SseFrame[]> {
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("text/event-stream");
  const frames: SseFrame[] = [];
  for (const block of (await response.text()).split(/\r?\n\r?\n/)) {
    const lines = block.split(/\r?\n/);
    const event = lines.find((line) => line.startsWith("event: "))?.slice("event: ".length).trim();
    const data = lines.find((line) => line.startsWith("data: "))?.slice("data: ".length);
    if (event) {
      frames.push({ event, data: data ? (JSON.parse(data) as Record<string, unknown>) : {} });
    }
  }
  return frames;
}

async function sseEvents(response: Response): Promise<string[]> {
  return (await sseFrames(response)).map((frame) => frame.event);
}

function adaptation(frames: SseFrame[]): {
  widget: string;
  previous_widget: string;
  simplification_angle: string;
} {
  const frame = frames.find((candidate) => candidate.event === "adaptive_widget");
  expect(frame, "still_confused turn must emit an adaptive_widget frame").toBeDefined();
  expect(frame?.data).toMatchObject({ triggered: true });
  return frame?.data as {
    widget: string;
    previous_widget: string;
    simplification_angle: string;
  };
}

async function answerMasteryTest(page: Page, answers: readonly AnswerEntry[]) {
  const form = page.getByRole("form", { name: /Mastery Test$/ });
  await expect(form).toBeVisible();
  const questions = form.locator("fieldset");
  await expect(questions).toHaveCount(answers.length);
  for (const [index, answer] of answers.entries()) {
    const q = questions.nth(index);
    if (answer.kind === "radio") {
      await q
        .getByRole("radio", { name: new RegExp(`\\. ${escapeRegex(answer.label)}$`) })
        .check();
    } else {
      await q.locator('input[type="number"]').fill(answer.value);
    }
  }
  await form.getByRole("button", { name: "Submit Lesson Test" }).click();
}

async function expectLessonOneMastered(page: Page) {
  const courses = await journeyReady(page);
  await expect(courses.getByTestId(`journey-lesson-${LESSON_1}`)).toHaveAttribute(
    "data-mastered",
    "true",
  );
  await expect(courses.getByTestId(`journey-lesson-${LESSON_2}`)).toHaveAttribute(
    "data-locked",
    "false",
  );
  await expect(courses.getByTestId(`journey-lesson-${LESSON_2}`)).toHaveAttribute(
    "data-mastered",
    "false",
  );
  await expect(courses.getByTestId(`journey-lesson-${LESSON_3}`)).toHaveAttribute(
    "data-locked",
    "true",
  );
  await expect(courses.getByTestId("journey-course-statistics")).toHaveAttribute(
    "data-locked",
    "true",
  );
  await expect(shown(page, "journey-summary")).toContainText("1 of 47 lessons mastered");
  await expect(shown(page, "journey-primary-cta")).toContainText(
    "Continue Accounting · Lesson 2: Cash vs. Profit",
  );
}

async function assertSourcesSheetClean(page: Page) {
  const drawer = page.locator("#evidence-drawer");
  await expect(drawer).toBeVisible();
  await expect(drawer).toHaveClass(/\blg-glass-sheet\b/);
  const chunkIds = await drawer
    .locator("[data-chunk-id]")
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-chunk-id") ?? "").filter(Boolean),
    );
  expect(chunkIds.length, "SourcesSheet must mount cited chunk cards").toBeGreaterThan(0);

  const visibleText = await drawer.innerText();
  expect(visibleText).not.toMatch(/\bchunkId\b|\bvideoId\b/i);
  expect(visibleText).not.toMatch(/#\d{4}\b/);
  for (const rawId of chunkIds) {
    expect(visibleText, `Raw chunkId "${rawId}" leaked into SourcesSheet text`).not.toContain(
      rawId,
    );
  }
}

test.describe("Golden learner journey: Landing -> Journey -> Lesson -> Simplify -> Mastery -> Persistence -> Open Q&A", () => {
  test.describe.configure({ mode: "serial" });

  let context: BrowserContext;
  let page: Page;
  let diag: PageDiagnostics;
  const turnActions: string[] = [];

  async function inNewBrowser(visit: (fresh: Page, turns: string[]) => Promise<void>) {
    const browser = context.browser();
    if (!browser) throw new Error("Browser instance unavailable");
    const other = await browser.newContext({
      baseURL: SIGNED_IN_URL,
      viewport: VIEWPORTS.desktop,
    });
    try {
      const fresh = await other.newPage();
      const freshDiag = attachPageDiagnostics(fresh);
      const turns: string[] = [];
      fresh.on("request", (request) => {
        if (request.method() === "POST" && turnLesson(request.url()) !== null) {
          turns.push(request.url());
        }
      });
      await visit(fresh, turns);
      assertCleanDiagnostics(freshDiag, "fresh browser context");
    } finally {
      await other.close();
    }
  }

  test.beforeAll(async ({ browser }, testInfo) => {
    context = await browser.newContext({
      ...testInfo.project.use,
      baseURL: SIGNED_IN_URL,
    });
    await resetOfflineLearner(context.request);
    turnActions.length = 0;
    page = await context.newPage();
    diag = attachPageDiagnostics(page);
    page.on("request", (request) => {
      if (request.method() !== "POST" || turnLesson(request.url()) === null) return;
      turnActions.push(String((request.postDataJSON() as { action?: unknown } | null)?.action));
    });
  });

  test.afterEach(() => {
    assertCleanDiagnostics(diag, "golden learner journey");
  });

  test.afterAll(async () => {
    await context?.close();
  });

  test("1. Landing Hero Story interactions & /learn Journey map (52px Liquid Glass header, 7 courses, zero jargon)", async () => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { level: 1, name: /Understand money, business, and value/i }),
    ).toBeVisible();

    // Header "Start Learning" routes to the 7-course /learn hub, while primary CTA
    // and "Try Lesson 1 free" keep direct entry into Course 1: Accounting.
    await expect(
      page.locator("header").getByRole("link", { name: "Start Learning" }),
    ).toHaveAttribute("href", "/learn");
    const primaryCta = page.getByRole("link", { name: /Start Course 1: Accounting/i }).first();
    await expect(primaryCta).toHaveAttribute("href", "/learn/accounting");

    // Interact with the 4-chapter Liquid Glass Hero Story.
    const story = page.locator('[aria-label="Interactive learning story preview"]');
    await expect(story).toBeVisible();
    await expect(story).toHaveClass(/\blg-glass\b/);
    const chapterTabs = story.getByRole("tablist", { name: "Preview chapters" });

    // Chapter 2: interactive Compound Growth slider updates ending value live.
    await chapterTabs.getByRole("tab", { name: "Live Models" }).click();
    await expect(chapterTabs.getByRole("tab", { name: "Live Models" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const rateSlider = story.getByRole("slider", { name: "Annual return" });
    await expect(story).toContainText("$46,610");
    await rateSlider.fill("12");
    await expect(story).toContainText("$96,463");

    // Chapter 4: real NYU Stern exam check awards immediate confirmation.
    await chapterTabs.getByRole("tab", { name: "Exam Check" }).click();
    await story
      .getByRole("button", {
        name: /The Income Statement records the \$50,000 sale, while Cash waits until January/i,
      })
      .click();
    await expect(story.getByText("Lesson complete — Next lesson unlocked")).toBeVisible();

    await expect(story.getByRole("link", { name: /Try Lesson 1 free/i })).toHaveAttribute(
      "href",
      "/learn/accounting",
    );

    // ProductManifesto Honesty Demo: calm refusal without internal jargon.
    const stockTipBtn = page.getByRole("button", {
      name: /Should I buy Nvidia before earnings/i,
    });
    await stockTipBtn.scrollIntoViewIfNeeded();
    await stockTipBtn.click();
    await expect(page.getByText("Principled boundary · No stock tips")).toBeVisible();

    // Closing pill and footer "Start Learning" both route to the /learn 7-course hub.
    await expect(
      page.getByRole("link", { name: /Free to start · Sign in with Google/i }),
    ).toHaveAttribute("href", "/learn");
    await page
      .getByRole("navigation", { name: "Footer" })
      .getByRole("link", { name: "Start Learning" })
      .click();
    await expect(page).toHaveURL(/\/learn$/);
    await expect(page.getByRole("heading", { level: 1, name: "Your course journey" })).toBeVisible();

    // Calm 52px Liquid Glass header on /learn.
    const journeyHeader = seen(page, "header.lg-glass-bar").first();
    await expect(journeyHeader).toBeVisible();
    const headerBox = await journeyHeader.boundingBox();
    expect(headerBox?.height ?? 0).toBeGreaterThanOrEqual(48);
    expect(headerBox?.height ?? 0).toBeLessThanOrEqual(58);

    // Zero institutional codes or "17 live widgets" copy on /learn.
    const journeyText = await page.evaluate(() => document.body.innerText);
    expect(journeyText).not.toMatch(/\bACC-101\b|\bVAL-301\b|\bCF-201\b|\bCLC-501\b/);
    expect(journeyText).not.toMatch(/17 live widgets/i);

    const courses = await journeyReady(page);
    const courseItems = courses.locator('[data-testid^="journey-course-"]');
    await expect(courseItems).toHaveCount(7);
    expect(
      await courseItems.evaluateAll((items) => items.map((item) => item.getAttribute("data-testid"))),
    ).toEqual(COURSES.map((course) => `journey-course-${course.slug}`));

    for (const [index, course] of COURSES.entries()) {
      const card = courses.getByTestId(`journey-course-${course.slug}`);
      await expect(card).toContainText(course.title);
      await expect(card).toHaveAttribute("data-locked", index === 0 ? "false" : "true");
      await expect(card).toHaveAttribute("data-completed", "false");
    }

    await expect(courses.getByTestId(`journey-lesson-${LESSON_1}`)).toHaveAttribute(
      "data-locked",
      "false",
    );
    await expect(courses.getByTestId(`journey-lesson-${LESSON_2}`)).toHaveAttribute(
      "data-locked",
      "true",
    );
    await expect(courses.locator('[data-testid^="journey-lesson-"]')).toHaveCount(47);
    await expect(
      courses.locator('[data-testid^="journey-lesson-"][data-locked="false"]'),
    ).toHaveCount(1);
    await expect(shown(page, "journey-primary-cta")).toContainText(
      "Start Lesson 1: First Look",
    );
    await expect(shown(page, "unlock-all-toggle")).toHaveAttribute("aria-checked", "false");

    await assertViewportFit(page, { label: "/learn desktop" });

    // Locked Lesson 2 direct URL refuses cleanly without firing any tutor turn.
    await inNewBrowser(async (fresh, turns) => {
      await fresh.goto(`/learn/accounting?lesson=${LESSON_2}`);
      await lessonWorkspaceReady(fresh);
      await assertSingleRowChrome(fresh, "locked Lesson 2");
      await settled(fresh);

      await expect(fresh.getByTestId("lesson-locked")).toBeVisible();
      await expect(fresh.getByTestId("lesson-lock-reason")).toContainText(
        `Pass '${LESSON_1_TITLE}' (>= 75%)`,
      );
      await expect(fresh.getByRole("link", { name: "Back to your lessons" })).toHaveAttribute(
        "href",
        "/learn",
      );
      await expect(cta(fresh)).toHaveCount(0);
      await expect(seen(fresh, "[data-cta]")).toHaveCount(0);

      const lockedSteps = await openLessonSteps(fresh);
      await expect(lockedSteps.getByRole("button", { name: /^Step 1: / })).toBeDisabled();
      await expect(
        lockedSteps.getByRole("button", { name: "Mastery Test (locked)" }),
      ).toBeDisabled();
      await closeLessonSteps(fresh);

      expect(turns).toEqual([]);
    });
  });

  test("2. Lesson 1 auto-welcome: single-row 52px chrome, LessonStepPopover, SyllabusDrawer steps, visual interaction & Composer", async () => {
    const welcome = nextTurn(page, "welcome_lesson");
    await shown(page, "journey-primary-cta").click();
    await expect(page).toHaveURL(new RegExp(`/learn/accounting\\?lesson=${LESSON_1}$`));
    await lessonWorkspaceReady(page);
    await expect(thread(page).getByText("Concept 1 of 4")).toBeVisible();
    await expect(thread(page).getByRole("heading", { name: STEP_TITLES[0] })).toBeVisible();
    await settled(page);
    expect(turnActions).toEqual(["welcome_lesson"]);

    // Verify true streaming deltas before final answer, no adaptation, ends with done.
    const events = await sseEvents(await welcome);
    expect(events.filter((event) => event === "answer_delta").length).toBeGreaterThan(10);
    expect(events.lastIndexOf("answer_delta")).toBeLessThan(events.indexOf("answer"));
    expect(events).not.toContain("adaptive_widget");
    expect(events.at(-1)).toBe("done");

    // Verify single-row 52px chrome (Row 2 LessonFlowRail permanently removed).
    await assertSingleRowChrome(page, "Lesson 1");
    await expect(lessonStepsNav(page)).toHaveCount(0);

    // PhaseStepper disappears after done; zero UsageChip telemetry; single confusion button.
    await expect(page.locator('[aria-label="Answer progress"]:visible')).toHaveCount(0);
    await expect(page.locator('[aria-label="Token usage"]')).toHaveCount(0);
    await expect(shown(page, "still-confused-btn")).toHaveCount(1);
    await expect(shown(page, "key-takeaway")).toBeVisible();
    await expect(shown(page, "experiment-banner")).toBeVisible();
    await expect(shown(page, "streaming-answer")).toHaveCount(0);

    // Conversational primary [data-cta] sits cleanly at the end of the tutor's reply,
    // starting disabled until the learner tries or reveals the active check.
    await expect(cta(page)).toBeVisible();
    await expect(cta(page)).toHaveAttribute("data-cta", "next");
    await expect(cta(page)).toContainText(`Continue to: ${STEP_TITLES[1]}`);
    await expect(cta(page)).toBeDisabled();

    // Open header LessonStepPopover: full untruncated step titles, active marker, locked Mastery Test.
    const stepTrigger = shown(page, "lesson-step-trigger");
    await expect(stepTrigger).toContainText("1 / 4");
    const stepsNav = await openLessonSteps(page);
    for (const title of STEP_TITLES) {
      await expect(stepsNav).toContainText(title);
    }
    await expect(stepsNav.getByRole("button", { name: /^Step 1: / })).toHaveAttribute(
      "aria-current",
      "step",
    );
    await expect(stepsNav.getByRole("button", { name: /^Step 1: / })).toHaveAttribute(
      "data-step-status",
      "active",
    );
    await expect(stepsNav.getByRole("button", { name: "Mastery Test (locked)" })).toBeDisabled();
    await closeLessonSteps(page);
    await expect(stepTrigger).toBeFocused();

    // Open SyllabusDrawer: active lesson expands inline with all concept steps + Mastery Test.
    const breadcrumb = shown(page, "lesson-breadcrumb-trigger");
    await breadcrumb.click();
    const syllabus = page.getByRole("complementary", { name: "Course syllabus" });
    await expect(syllabus).toBeVisible();
    const activeLessonSteps = syllabus.getByRole("list", { name: "Active lesson steps" });
    await expect(activeLessonSteps).toBeVisible();
    for (const title of STEP_TITLES) {
      await expect(activeLessonSteps).toContainText(title);
    }
    await expect(activeLessonSteps.getByRole("button", { name: /^Step 1: / })).toHaveAttribute(
      "aria-current",
      "step",
    );
    await expect(
      activeLessonSteps.getByRole("button", { name: "Mastery Test (locked)" }),
    ).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(syllabus).toBeHidden();

    // Right pane interactive visual: PredictCheckCard opens Step 1, and answering unlocks Continue.
    const predict = seen(page, '[data-widget="PredictCheckCard"]');
    await expect(predict).toBeVisible();
    const interactTurn = nextTurn(page, "widget_interaction");
    await predict
      .getByRole("button", { name: /Record and organize past money moves fairly under steady rules/i })
      .click();
    await interactTurn;
    await settled(page);
    expect(turnActions.at(-1)).toBe("widget_interaction");
    await expect(cta(page)).toBeEnabled();

    const afterInteractSteps = await openLessonSteps(page);
    await expect(afterInteractSteps.getByRole("button", { name: /^Step 1: / })).toHaveAttribute(
      "data-step-status",
      "interacted",
    );
    await closeLessonSteps(page);

    // Floating Liquid Glass Composer: send via Enter key AND send via Send button.
    const composer = page.getByRole("form", { name: "Ask a question" });
    await expect(composer).toHaveClass(/\blg-glass\b/);
    const input = composer.getByRole("textbox");

    await input.fill("Why is cash flow different from accounting profit?");
    await input.press("Enter");
    await expect(
      thread(page).getByRole("heading", {
        name: "Why is cash flow different from accounting profit?",
      }),
    ).toBeVisible();
    await settled(page);
    expect(turnActions.at(-1)).toBe("user_message");

    await input.fill("Who uses the balance sheet?");
    await composer.getByRole("button", { name: "Send" }).click();
    await expect(
      thread(page).getByRole("heading", { name: "Who uses the balance sheet?" }),
    ).toBeVisible();
    await settled(page);
    expect(turnActions.at(-1)).toBe("user_message");

    await assertViewportFit(page, { label: "Lesson 1 after composer turns" });
  });

  test("3. \"Simpler visual\" x2 rotates widgets cleanly under calm \"Simpler view\" badge with single trigger", async () => {
    await expect(shown(page, "adaptive-widget-badge")).toHaveCount(0);
    await expect(shown(page, "still-confused-btn")).toHaveCount(1);

    const confused = shown(page, "still-confused-btn");
    await expect(confused).toHaveAccessibleName(/I don't understand — show a simpler visual/);
    await expect(confused).toHaveText("I don't understand");
    await expect(confused).toBeEnabled();

    // First confusion click -> ConceptBreakdownMap
    const firstTurn = nextTurn(page, "still_confused");
    await confused.click();
    await expect(
      thread(page).getByRole("heading", {
        name: `Can you explain ${STEP_TITLES[0]} more simply?`,
      }),
    ).toBeVisible();
    await settled(page);
    expect(turnActions.at(-1)).toBe("still_confused");

    const firstFrames = await sseFrames(await firstTurn);
    const firstAdapt = adaptation(firstFrames);
    expect(firstAdapt).toMatchObject({
      widget: "ConceptBreakdownMap",
      previous_widget: "PredictCheckCard",
    });

    const badge = shown(page, "adaptive-widget-badge");
    await expect(badge).toBeVisible();
    await expect(badge).toContainText("Simpler view");
    await expect(badge).toHaveAttribute("data-simplification-angle", "analogy_map");
    await expect(seen(page, '[data-widget="ConceptBreakdownMap"]')).toBeVisible();
    await expect(seen(page, '[data-widget="PredictCheckCard"]')).toHaveCount(0);
    await expect(shown(page, "still-confused-btn")).toHaveCount(1);
    await expect(thread(page)).toContainText("No rush");

    // Second confusion click -> FormulaBreakdownCard, with KaTeX clipping checks.
    const secondTurn = nextTurn(page, "still_confused");
    await shown(page, "still-confused-btn").click();
    const secondResponse = await secondTurn;
    await settled(page);
    expect(turnActions.slice(-2)).toEqual(["still_confused", "still_confused"]);

    const reqBody = secondResponse.request().postDataJSON() as { shown_widgets?: string[] | null };
    expect(reqBody.shown_widgets).toEqual(
      expect.arrayContaining(["PredictCheckCard", "ConceptBreakdownMap"]),
    );

    const secondAdapt = adaptation(await sseFrames(secondResponse));
    expect(secondAdapt.widget).toBe("FormulaBreakdownCard");
    expect(secondAdapt.previous_widget).toBe("ConceptBreakdownMap");
    expect(secondAdapt.simplification_angle).toBe("formula_parts");

    await expect(badge).toBeVisible();
    await expect(badge).toContainText("Simpler view");
    await expect(badge).toHaveAttribute("data-simplification-angle", secondAdapt.simplification_angle);
    await expect(seen(page, '[data-widget="FormulaBreakdownCard"]')).toBeVisible();
    await expect(seen(page, '[data-widget="ConceptBreakdownMap"]')).toHaveCount(0);
    await expect(shown(page, "still-confused-btn")).toHaveCount(1);
    await assertViewportFit(page, { label: "Lesson 1 FormulaBreakdownCard (Simpler view #2)" });

    const stepsAfterAdapt = await openLessonSteps(page);
    await expect(stepsAfterAdapt.getByRole("button", { name: /^Step 1: / })).toHaveAttribute(
      "data-step-status",
      "interacted",
    );
    await closeLessonSteps(page);
  });

  test("4. Conversational CTA progression -> Failed Mastery Test (single ScoreRing) -> Remediation -> Passed Retake -> Celebration & SQLite proof", async () => {
    for (const index of [1, 2, 3]) {
      await expect(cta(page)).toHaveAttribute("data-cta", "next");
      await expect(cta(page)).toContainText(`Continue to: ${STEP_TITLES[index]}`);
      await cta(page).click();

      await expect(thread(page).getByText(`Concept ${index + 1} of 4`)).toBeVisible();
      await expect(thread(page).getByRole("heading", { name: STEP_TITLES[index] })).toBeVisible();
      await settled(page);

      const stepsNav = await openLessonSteps(page);
      await expect(
        stepsNav.getByRole("button", { name: new RegExp(`^Step ${index}: `) }),
      ).toHaveAttribute("data-step-status", "completed");
      await expect(
        stepsNav.getByRole("button", { name: new RegExp(`^Step ${index + 1}: `) }),
      ).toHaveAttribute("aria-current", "step");
      await closeLessonSteps(page);

      // Complete or reveal each step's active check to unlock Continue / Mastery Test.
      await expect(cta(page)).toBeDisabled();
      const interactTurn = nextTurn(page, "widget_interaction");
      await page.getByRole("button", { name: "Show me the answer" }).click();
      await interactTurn;
      await settled(page);
      await expect(cta(page)).toBeEnabled();
    }
    await expect(shown(page, "adaptive-widget-badge")).toHaveCount(0);

    await expect(cta(page)).toHaveAttribute("data-cta", "exam");
    await expect(cta(page)).toContainText("Take Mastery Test");
    await cta(page).click();

    await expect(page.getByRole("form", { name: /Mastery Test$/ })).toBeVisible();
    await expect(cta(page)).toHaveCount(0);
    const examSteps = await openLessonSteps(page);
    await expect(
      examSteps.getByRole("button", { name: "Mastery Test (unlocked)" }),
    ).toHaveAttribute("aria-current", "step");
    await closeLessonSteps(page);

    // Failed attempt: single ResultPanel ScoreRing (duplicate LessonMasteryBanner suppressed).
    await answerMasteryTest(page, WRONG);
    const failedResult = page.getByRole("region", { name: "Test result" });
    await expect(failedResult).toBeVisible();
    await expect(failedResult).toHaveAttribute("data-result", "review");
    await expect(failedResult).toContainText("You need 75% to pass.");
    await expect(seen(page, "[data-score-ring]")).toHaveCount(1);
    await expect(page.getByRole("region", { name: "Mastery result" })).toHaveCount(0);
    await expect(shown(page, "course-completion-modal")).toHaveCount(0);

    // Remediate weak concept.
    await failedResult.getByRole("button", { name: /Review weak concept/i }).first().click();
    await expect(thread(page).getByText("Review · Concept 1 of 4")).toBeVisible();
    await settled(page);
    expect(turnActions.at(-1)).toBe("remediate");
    await expect(page.getByRole("form", { name: /Mastery Test$/ })).toHaveCount(0);

    const reviewSteps = await openLessonSteps(page);
    await expect(reviewSteps.getByRole("button", { name: /^Step 1: / })).toHaveAttribute(
      "aria-current",
      "step",
    );
    await closeLessonSteps(page);

    // Retake & pass Mastery Test; verify server-side SQLite persistence before browser saves anything.
    const masterySaves: string[] = [];
    const recordMasterySave = (request: Request) => {
      if (request.method() !== "POST" || new URL(request.url()).pathname !== PROGRESS_API) return;
      const body = request.postDataJSON() as {
        state?: { lessons?: Record<string, { mastered?: boolean }> };
      } | null;
      if (body?.state?.lessons?.[LESSON_1]?.mastered === true) masterySaves.push(request.url());
    };
    page.on("request", recordMasterySave);

    const graded = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" && new URL(response.url()).pathname === GRADE_API,
    );
    await expect(cta(page)).toHaveAttribute("data-cta", "retake");
    await expect(cta(page)).toContainText("Retake Mastery Test");
    await cta(page).click();
    await answerMasteryTest(page, RIGHT);
    const grade = await graded;
    expect(grade.status()).toBe(200);
    expect(await grade.json()).toMatchObject({
      persisted: true,
      next_lesson_id: LESSON_2,
      result: { passed: true, score: 1 },
      journey: { mastered_lessons: 1 },
      updated_state: { lessons: { [LESSON_1]: { mastered: true, best_score: 1, attempts: 2 } } },
    });

    // Celebration modal: check score, unlocked Lesson 2, keyboard focus & Escape close.
    const celebration = shown(page, "course-completion-modal");
    await expect(celebration).toBeVisible();
    await expect(celebration).toHaveAttribute("data-kind", "lesson");
    await expect(celebration.getByTestId("completion-score")).toHaveText("100%");
    await expect(celebration.getByTestId("completion-next")).toContainText(
      `Lesson 2: ${LESSON_2_TITLE}`,
    );
    await expect(celebration.getByRole("button", { name: "Next Lesson →" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(celebration).toHaveCount(0);

    // Passed result panel: still strictly ONE ScoreRing; header step popover marks Mastery Test mastered.
    const passedResult = page.getByRole("region", { name: "Test result" });
    await expect(passedResult).toHaveAttribute("data-result", "passed");
    await expect(passedResult).toContainText("Mastery reached");
    await expect(seen(page, "[data-score-ring]")).toHaveCount(1);
    await expect(page.getByRole("region", { name: "Mastery result" })).toHaveCount(0);
    await expect(shown(page, "lesson-step-trigger")).toContainText("Done");
    const masteredSteps = await openLessonSteps(page);
    await expect(
      masteredSteps.getByRole("button", { name: "Mastery Test (mastered)" }),
    ).toBeVisible();
    await closeLessonSteps(page);

    // Immediate hard reload proves SQLite persistence with zero redundant browser mastery POST.
    expect(masterySaves, "Browser should not redundantly POST mastery after grade").toEqual([]);
    page.off("request", recordMasterySave);
    const turnsBeforeReload = turnActions.length;
    await page.reload();
    await lessonWorkspaceReady(page);
    await assertSingleRowChrome(page, "Lesson 1 after reload");
    const reloadedSteps = await openLessonSteps(page);
    await expect(
      reloadedSteps.getByRole("button", { name: "Mastery Test (mastered)" }),
    ).toBeVisible();
    await closeLessonSteps(page);
    await expect(page.getByRole("region", { name: "Lesson overview" })).toContainText("Mastered 100%");
    await expect(cta(page)).toHaveAttribute("data-cta", "next_lesson");
    await expect(cta(page)).toContainText("Next Lesson");
    await expect(shown(page, "course-completion-modal")).toHaveCount(0);
    expect(turnActions.length).toBe(turnsBeforeReload);

    // Return to /learn via "Back to lessons" link.
    await page.getByRole("link", { name: "Back to lessons" }).click();
    await expect(page).toHaveURL(/\/learn$/);
    await expectLessonOneMastered(page);
    await expect(journeyList(page).getByTestId(`journey-lesson-${LESSON_2}`).getByRole("link")).toBeVisible();
  });

  test("5. Reload and fresh browser context prove SQLite mastery persistence", async () => {
    const journey = await context.request.get(JOURNEY_API);
    expect(await journey.json()).toMatchObject({
      persisted: true,
      storage_backend: "sqlite",
      journey: { mastered_lessons: 1, unlock_all_mode: false },
      state: { lessons: { [LESSON_1]: { mastered: true, best_score: 1, attempts: 2 } } },
    });

    await page.reload();
    await expectLessonOneMastered(page);

    await inNewBrowser(async (fresh, turns) => {
      await fresh.goto("/learn");
      await expectLessonOneMastered(fresh);

      await fresh.goto(LESSON_1_URL);
      await lessonWorkspaceReady(fresh);
      const freshSteps = await openLessonSteps(fresh);
      await expect(
        freshSteps.getByRole("button", { name: "Mastery Test (mastered)" }),
      ).toBeVisible();
      await closeLessonSteps(fresh);
      await expect(fresh.getByRole("region", { name: "Lesson overview" })).toContainText(
        "Mastered 100%",
      );
      await expect(cta(fresh)).toHaveAttribute("data-cta", "next_lesson");
      await expect(cta(fresh)).toContainText("Next Lesson");
      await expect(fresh.getByTestId("course-completion-modal")).toHaveCount(0);
      expect(turns).toEqual([]);
    });
  });

  test("6. Unlock all lessons unlocks Courses 2..7 and persists across reload", async () => {
    const courses = await journeyReady(page);
    const lifeCycle = courses.getByTestId("journey-course-corporate-life-cycle");
    await expect(lifeCycle).toContainText("The Corporate Life Cycle");
    await expect(lifeCycle).toHaveAttribute("data-locked", "true");

    const unlockSwitch = shown(page, "unlock-all-toggle");
    await expect(unlockSwitch).toHaveRole("switch");
    await expect(unlockSwitch).toHaveAttribute("aria-checked", "false");

    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" && new URL(response.url()).pathname === PREFERENCES_API,
    );
    await unlockSwitch.click();
    await expect(unlockSwitch).toHaveAttribute("aria-checked", "true");
    await expect(page.getByText("Free-explore mode · All 47 lessons open")).toBeVisible();

    for (const course of COURSES) {
      await expect(courses.getByTestId(`journey-course-${course.slug}`)).toHaveAttribute(
        "data-locked",
        "false",
      );
    }
    await expect(courses.locator('[data-testid^="journey-lesson-"][data-locked="true"]')).toHaveCount(
      0,
    );
    await expect(
      courses.locator('[data-testid^="journey-lesson-"][data-locked="false"]'),
    ).toHaveCount(47);

    const prefRes = await saved;
    expect(prefRes.request().postDataJSON()).toMatchObject({ unlock_all_mode: true });
    expect(await prefRes.json()).toMatchObject({
      persisted: true,
      journey: { unlock_all_mode: true },
    });

    await page.reload();
    await journeyReady(page);
    await expect(shown(page, "unlock-all-toggle")).toHaveAttribute("aria-checked", "true");
    await expect(
      journeyList(page).getByTestId("journey-course-corporate-life-cycle"),
    ).toHaveAttribute("data-locked", "false");
    await expect(journeyList(page).getByTestId(`journey-lesson-${LESSON_1}`)).toHaveAttribute(
      "data-mastered",
      "true",
    );
  });

  test("7. Later lesson slider, quiet SourcesSheet, Progress export/import & Open Q&A single-row floating Filters popover", async () => {
    const courses = await journeyReady(page);
    await courses.getByTestId("journey-toggle-foundations-of-finance").click();
    await courses.getByTestId(`journey-lesson-${SLIDER_LESSON}`).getByRole("link").click();
    await expect(page).toHaveURL(
      new RegExp(`/learn/foundations-of-finance\\?lesson=${SLIDER_LESSON}$`),
    );
    await lessonWorkspaceReady(page);
    await expect(thread(page).getByText("Concept 1 of 4")).toBeVisible();
    await expect(thread(page).getByRole("heading", { name: SLIDER_STEP_TITLE })).toBeVisible();
    await settled(page);

    // Lessons after Lesson 1 begin with a Quick Warm-Up Recall card before revealing today's visual.
    const warmup = seen(page, '[data-widget="PredictCheckCard"]');
    await expect(warmup).toBeVisible();
    const warmupGroups = warmup.getByRole("group");
    const groupCount = await warmupGroups.count();
    for (let i = 0; i < groupCount; i += 1) {
      await warmupGroups.nth(i).getByRole("button").first().click();
    }
    const warmupTurn = nextTurn(page, "widget_interaction");
    await warmup.getByRole("button", { name: /Submit warm-up & start lesson/i }).click();
    await warmupTurn;
    await settled(page);

    await expect(seen(page, '[data-chart="cash-flow-timeline"]')).toBeVisible();

    const total = shown(page, "timeline-total");
    const before = await total.textContent();
    await page.getByRole("slider", { name: "Discount rate" }).fill("14");
    await expect(total).not.toHaveText(before ?? "");
    await expect(total).toContainText("vs. lesson");

    const summary = seen(page, "[data-interaction-summary]");
    await expect(summary).toContainText("14");
    const shared = ((await summary.textContent()) ?? "").trim();
    await page.getByRole("button", { name: /Share with Tutor/i }).click();
    await expect(thread(page).getByRole("heading", { name: shared })).toBeVisible();
    await settled(page);
    expect(turnActions.at(-1)).toBe("widget_interaction");
    await expect(shown(page, "experiment-banner")).toHaveCount(0);

    // Quiet bottom-right Sources button opens .lg-glass-sheet SourcesSheet (#evidence-drawer)
    // with zero raw chunkId/videoId text and closes cleanly on Escape.
    const sourcesTrigger = shown(page, "sources-trigger");
    await expect(sourcesTrigger).toBeVisible();
    await sourcesTrigger.click();
    await assertSourcesSheetClean(page);
    await page.keyboard.press("Escape");
    await expect(page.locator("#evidence-drawer")).toBeHidden();

    // Open the account menu to check the saved preference, export/import, and Open Q&A.
    const moreBtn = page.getByRole("button", { name: "Account menu" });
    await moreBtn.click();
    const moreMenu = page.getByRole("menu", { name: "Account menu" });
    await expect(moreMenu).toBeVisible();
    await expect(
      moreMenu.getByRole("menuitemcheckbox", { name: /Unlock all lessons/i }),
    ).toHaveAttribute("aria-checked", "true");

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      moreMenu.getByRole("button", { name: "Export progress" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(
      /^diversified-progress-\d{4}-\d{2}-\d{2}\.json$/,
    );
    const exported = JSON.parse(await readFile((await download.path()) ?? "", "utf-8"));
    expect(exported).toMatchObject({ format: "diversified-progress", version: 2 });

    const importInput = moreMenu.getByLabel("Import progress");
    await importInput.setInputFiles({
      name: "broken.json",
      mimeType: "application/json",
      buffer: Buffer.from("{ broken"),
    });
    await expect(moreMenu.getByRole("alert")).toContainText("not valid JSON");

    const validImport = {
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
    await importInput.setInputFiles({
      name: "progress.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(validImport)),
    });
    await expect(moreMenu.getByRole("status")).toContainText("Progress restored for 1 lesson.");

    // Switch to Open Q&A via the menu item: zero step trigger, zero step nav, zero [data-cta], single-row 52px chrome.
    await moreMenu.getByRole("menuitem", { name: /Ask anything \(Open Q&A\)/i }).click();
    await expect(shown(page, "lesson-step-trigger")).toHaveCount(0);
    await expect(lessonStepsNav(page)).toHaveCount(0);
    await expect(cta(page)).toHaveCount(0);
    await expect(seen(page, "[data-cta]")).toHaveCount(0);
    await assertSingleRowChrome(page, "Open Q&A mode");

    // Header Filters button opens floating .lg-glass-popover Topic filters without adding a second bar.
    const filtersBtn = page.getByRole("button", { name: /^Filters\b/i });
    await expect(filtersBtn).toHaveAttribute("aria-expanded", "false");
    await filtersBtn.click();
    await expect(filtersBtn).toHaveAttribute("aria-expanded", "true");
    const filterStrip = page.getByRole("region", { name: "Topic filters" });
    await expect(filterStrip).toBeVisible();
    await expect(filterStrip).toHaveClass(/\blg-glass-popover\b/);
    await filterStrip.getByRole("button", { name: "Slides" }).click();
    await expect(filterStrip.getByRole("button", { name: "Slides" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await filterStrip.getByRole("button", { name: "All", exact: true }).click();
    await filtersBtn.click();
    await expect(filtersBtn).toHaveAttribute("aria-expanded", "false");

    // Send a free-form Open Q&A question and verify grounded answer + quiet SourcesSheet.
    const composer = page.getByRole("form", { name: "Ask a question" });
    const textbox = composer.getByRole("textbox");
    await textbox.fill("How do you estimate the cost of capital?");
    await textbox.press("Enter");
    await expect(
      thread(page).getByRole("heading", { name: "How do you estimate the cost of capital?" }),
    ).toBeVisible();
    await settled(page);
    await expect(shown(page, "sources-trigger")).toBeVisible();
    await shown(page, "sources-trigger").click();
    await assertSourcesSheetClean(page);
    await page.keyboard.press("Escape");
    await expect(page.locator("#evidence-drawer")).toBeHidden();
  });
});
