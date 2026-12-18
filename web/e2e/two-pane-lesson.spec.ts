/**
 * The two-pane lesson workspace (restored PR #57 UI/UX):
 * StudioHeader + SyllabusDrawer, ResizableSplitPane (drag, keyboard, dblclick, reload, and
 * desktop maximize toggle), StepPopover, ChatPane (earlier-turns <details> + StillConfusedButton
 * "I don't understand"), VisualPane + Sources (N) -> SourcesSheet, Composer, TimeValueLine widget
 * persistence, ConceptSheet, locked-lesson guardrail, and the < 1024px Lesson/Visual segmented
 * view. Every test starts from a fresh learner.
 */
import { expect, lessonPath, resetLearner, test, VIEWPORTS } from "./fixtures";
import {
  boxOf,
  composerInput,
  expectNoRatioText,
  firstTwoLessons,
  lessonBeats,
  lessonWithWidgetOnStep,
  openConceptSheet,
  openLesson,
  openStepPopover,
  passStepAndContinue,
  sendButton,
  splitRatio,
  stepPill,
  unlockAll,
} from "./helpers/lesson";

const SPLIT_KEY = "diversified-split-ratio";
const TURN_URL = "**/api/bff/api/lesson/*/turn";
const [FIRST, SECOND] = firstTwoLessons();
const FIRST_ID = FIRST.sessionId;

test.beforeEach(() => {
  resetLearner();
});

test.describe("two-pane lesson at 1440", () => {
  test("StudioHeader and SyllabusDrawer toggle course/all views and restore focus on Escape", async ({
    signedInPage: page,
  }) => {
    await openLesson(page, FIRST_ID);

    const header = page.locator('header[data-variant="lesson"].lg-glass-bar');
    await expect(header).toBeVisible();
    await expect(header.getByRole("link", { name: "Back to Lessons", exact: true })).toHaveAttribute(
      "href",
      "/learn",
    );

    const trigger = header.getByTestId("lesson-breadcrumb-trigger");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await trigger.click();

    const drawer = page.getByRole("dialog", { name: "Course syllabus" });
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveAttribute("aria-modal", "true");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(drawer.getByRole("heading", { level: 2, name: "Syllabus", exact: true })).toBeVisible();
    await expect(drawer.getByRole("list", { name: "Active lesson steps" })).toBeVisible();

    await drawer.getByRole("button", { name: "All 7 courses", exact: true }).click();
    await expect(drawer.getByText("07", { exact: true })).toBeVisible();
    await expect(drawer.getByText("Investment Philosophies", { exact: true })).toBeVisible();

    await drawer.getByRole("button", { name: "This course", exact: true }).click();
    await expect(drawer.getByRole("list", { name: "Active lesson steps" })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();
  });

  test("conversation sits left of the picture with the split handle between", async ({
    signedInPage: page,
  }) => {
    await openLesson(page, FIRST_ID);
    const chat = await boxOf(page, "chat-pane");
    const handle = await boxOf(page, "split-handle");
    const visual = await boxOf(page, "visual-pane");
    expect(chat.x + chat.width).toBeLessThanOrEqual(handle.x + 1);
    expect(handle.x + handle.width).toBeLessThanOrEqual(visual.x + 1);
    expect(Math.abs(chat.y - visual.y)).toBeLessThan(40);
    await expect(page.getByTestId("lesson-actions")).toBeVisible();
  });

  test("dragging the split resizes both panes, shows no number, and survives reload", async ({
    signedInPage: page,
  }) => {
    await openLesson(page, FIRST_ID);
    const left = page.locator('section[data-pane="left"]');
    const before = await splitRatio(page);
    const leftBefore = (await left.boundingBox())?.width ?? 0;
    await expectNoRatioText(page, before);

    const handle = await boxOf(page, "split-handle");
    const y = handle.y + handle.height / 2;
    await page.mouse.move(handle.x + handle.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(handle.x + 180, y, { steps: 6 });
    await expect.poll(() => splitRatio(page)).toBeGreaterThan(before + 5);
    const during = await splitRatio(page);
    await expectNoRatioText(page, during);
    await page.mouse.up();

    const after = await splitRatio(page);
    expect((await left.boundingBox())?.width ?? 0).toBeGreaterThan(leftBefore + 100);
    await expectNoRatioText(page, after);
    expect(await page.evaluate((k) => localStorage.getItem(k), SPLIT_KEY)).toBe(String(after));

    await page.reload();
    await expect(page.getByTestId("tutor-message").first()).toBeVisible();
    await expect(page.getByTestId("split-handle")).toHaveAttribute("aria-valuenow", String(after));
    expect((await left.boundingBox())?.width ?? 0).toBeGreaterThan(leftBefore + 100);
  });

  test("keyboard and double-click move the split and update aria-valuenow", async ({
    signedInPage: page,
  }) => {
    await openLesson(page, FIRST_ID);
    const handle = page.getByTestId("split-handle");
    await handle.focus();
    const steps: Array<[string, number]> = [
      ["Enter", 50],
      ["ArrowRight", 52],
      ["Shift+ArrowRight", 62],
      ["ArrowLeft", 60],
      ["Home", 25],
      ["End", 75],
    ];
    for (const [key, value] of steps) {
      await page.keyboard.press(key);
      await expect(handle, `after ${key}`).toHaveAttribute("aria-valuenow", String(value));
      await expectNoRatioText(page, value);
    }
    await handle.dblclick();
    await expect(handle).toHaveAttribute("aria-valuenow", "50");
    await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), SPLIT_KEY)).toBe("50");
  });

  test("visual stage maximize toggle expands full width and restores split view", async ({
    signedInPage: page,
  }) => {
    await unlockAll(page);
    await openLesson(page, SECOND.sessionId);
    await passStepAndContinue(page, SECOND.sessionId, 0);

    const toggle = page.getByTestId("stage-maximize-toggle");
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(toggle).toHaveAttribute("aria-label", "Expand visual stage");

    const right = page.locator('section[data-pane="right"]');
    const splitWidth = (await right.boundingBox())?.width ?? 0;

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(toggle).toHaveAttribute("aria-label", "Restore split view");
    await expect(page.locator('section[data-pane="left"]')).toBeHidden();
    await expect(page.getByTestId("split-handle")).toBeHidden();
    const expandedWidth = (await right.boundingBox())?.width ?? 0;
    expect(expandedWidth).toBeGreaterThan(splitWidth + 300);

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(toggle).toHaveAttribute("aria-label", "Expand visual stage");
    await expect(page.locator('section[data-pane="left"]')).toBeVisible();
    await expect(page.getByTestId("split-handle")).toBeVisible();
  });

  test("VisualPane Sources (N) pill opens SourcesSheet and Escape restores focus", async ({
    signedInPage: page,
  }) => {
    await unlockAll(page);
    await openLesson(page, SECOND.sessionId);

    const trigger = page.getByTestId("sources-trigger");
    await expect(trigger).toBeVisible();
    await expect(trigger).toHaveText(/^Sources \(\d+\)$/);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");

    await trigger.click();
    const sheet = page.locator("#evidence-drawer");
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute("role", "dialog");
    await expect(sheet).toHaveAttribute("aria-label", "Lesson sources");
    await expect(sheet).toHaveAttribute("aria-modal", "true");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(sheet.getByRole("heading", { level: 2, name: "Lesson Sources", exact: true })).toBeVisible();
    await expect(sheet.getByRole("listitem").first()).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();
  });

  test("Enter sends, Shift+Enter adds a line, Send sends: one learner and one tutor message each", async ({
    signedInPage: page,
  }) => {
    let turns = 0;
    page.on("request", (req) => {
      if (req.method() === "POST" && /\/api\/bff\/api\/lesson\/[^/]+\/turn$/.test(req.url())) turns += 1;
    });
    await openLesson(page, FIRST_ID);
    const learner = page.getByTestId("learner-message");
    const tutor = page.getByTestId("tutor-message");
    const learnerStart = await learner.count();
    const tutorStart = await tutor.count();
    const input = composerInput(page);

    await input.fill("What does a balance sheet show?");
    await input.press("Shift+Enter");
    await input.pressSequentially("And why does it balance?");
    await expect(input).toHaveValue("What does a balance sheet show?\nAnd why does it balance?");
    expect(turns).toBe(0);

    await input.press("Enter");
    await expect(learner).toHaveCount(learnerStart + 1);
    await expect(tutor).toHaveCount(tutorStart + 1);
    await expect(input).toHaveValue("");

    await input.fill("What is an income statement?");
    await sendButton(page).click();
    await expect(learner).toHaveCount(learnerStart + 2);
    await expect(tutor).toHaveCount(tutorStart + 2);
    expect(turns).toBe(2);
  });

  test("while Thinking… shows, a second send is blocked", async ({ signedInPage: page }) => {
    await openLesson(page, FIRST_ID);
    const learner = page.getByTestId("learner-message");
    const tutor = page.getByTestId("tutor-message");
    const learnerStart = await learner.count();
    const tutorStart = await tutor.count();

    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let turns = 0;
    await page.route(TURN_URL, async (route) => {
      turns += 1;
      await held;
      await route.continue();
    });

    const input = composerInput(page);
    await input.fill("What is an asset?");
    await input.press("Enter");
    await expect(page.getByRole("status").filter({ hasText: "Thinking…" })).toBeVisible();
    await input.fill("A second question while busy");
    await expect(sendButton(page)).toBeDisabled();
    await input.press("Enter");
    await sendButton(page).click({ force: true });
    expect(turns).toBe(1);

    release();
    await expect(page.getByRole("status").filter({ hasText: "Thinking…" })).toBeHidden();
    await expect(learner).toHaveCount(learnerStart + 1);
    await expect(tutor).toHaveCount(tutorStart + 1);
    expect(turns).toBe(1);
    await page.unroute(TURN_URL);
  });

  test("StillConfusedButton displays \"I don't understand\" and adds a tutor reply", async ({
    signedInPage: page,
  }) => {
    await openLesson(page, FIRST_ID);
    const tutor = page.getByTestId("tutor-message");
    const start = await tutor.count();
    const confused = page.getByTestId("still-confused-btn");
    await expect(confused).toBeVisible();
    await expect(confused).toContainText("I don't understand");
    await confused.click();
    await expect(tutor).toHaveCount(start + 1);
  });

  test("Continue moves to step 2 and collapses earlier turns into a <details> disclosure", async ({
    signedInPage: page,
  }) => {
    await openLesson(page, FIRST_ID);
    const total = lessonBeats(FIRST_ID).length;
    await expect(stepPill(page)).toHaveText(new RegExp(`Step 1 of ${total}`));
    await passStepAndContinue(page, FIRST_ID, 0);
    await expect(stepPill(page)).toHaveText(new RegExp(`Step 2 of ${total}`));

    const earlier = page.getByTestId("chat-pane").locator("details").first();
    await expect(earlier).toBeVisible();
    await expect(earlier).not.toHaveAttribute("open", "");
    const summary = earlier.locator("summary");
    await expect(summary).toContainText("Earlier in this lesson");
    await expect(summary).toContainText(/\d+ exchanges?/);

    await summary.click();
    await expect(earlier).toHaveAttribute("open", "");
    await expect(earlier.getByTestId("tutor-message").first()).toBeVisible();
  });

  test("a widget keeps its value across reload", async ({ signedInPage: page }) => {
    // No lesson mounts a widget on step 1, so use the first lesson with one on step 2.
    const lesson = lessonWithWidgetOnStep("TimeValueLine", 1);
    await unlockAll(page);
    await openLesson(page, lesson.sessionId);
    await passStepAndContinue(page, lesson.sessionId, 0);
    const slider = page.getByTestId("visual-pane").getByRole("slider", { name: "Time Horizon (Years)" });
    await expect(slider).toBeVisible();
    const start = Number(await slider.inputValue());
    const atMax = start >= Number(await slider.getAttribute("max"));
    const saved = page.waitForResponse(
      (res) => res.request().method() === "POST" && res.url().includes("/api/bff/api/widgets/events"),
    );
    await slider.focus();
    await page.keyboard.press(atMax ? "ArrowLeft" : "ArrowRight");
    expect((await saved).ok()).toBe(true);
    const step = Number((await slider.getAttribute("step")) ?? "1");
    const moved = String(start + (atMax ? -step : step));
    await expect(slider).toHaveValue(moved);

    await page.reload();
    await expect(stepPill(page)).toHaveText(/Step 2 of/);
    await expect(slider).toHaveValue(moved);
  });

  test("step popover: visited steps jump back, future steps are disabled", async ({
    signedInPage: page,
  }) => {
    await openLesson(page, FIRST_ID);
    await passStepAndContinue(page, FIRST_ID, 0);
    const popover = await openStepPopover(page);
    const steps = popover.locator("button[data-step-status]");
    await expect(steps).toHaveCount(lessonBeats(FIRST_ID).length);
    await expect(steps.nth(1)).toHaveAttribute("data-step-status", "current");
    await expect(steps.nth(1)).toBeFocused();
    await expect(steps.nth(0)).toHaveAttribute("data-step-status", /done|visited/);
    await expect(steps.nth(0)).toBeEnabled();
    await expect(steps.nth(2)).toHaveAttribute("data-step-status", "future");
    await expect(steps.nth(2)).toBeDisabled();

    await steps.nth(0).click();
    await expect(popover).toBeHidden();
    await expect(stepPill(page)).toHaveText(/Step 1 of/);
    await expect(stepPill(page)).toBeFocused();
  });

  test("a term chip opens the concept sheet; Escape closes it and returns focus", async ({
    signedInPage: page,
  }) => {
    await openLesson(page, FIRST_ID);
    const [chip, sheet] = await openConceptSheet(page);
    await expect(sheet).toHaveAttribute("aria-modal", "true");
    await expect(sheet.getByRole("button", { name: "Close" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(chip).toBeFocused();
  });

  test("a locked lesson points back to the lesson before it", async ({
    signedInPage: page,
    signedInDiagnostics,
  }) => {
    const isLockedStart = (url: string, status: number) =>
      status === 403 && url.includes(`/api/lesson/${encodeURIComponent(SECOND.sessionId)}/`);
    signedInDiagnostics.allowResponse((res) => isLockedStart(res.url(), res.status()));
    await page.goto(lessonPath(SECOND.sessionId));
    const locked = page.getByTestId("locked-lesson");
    await expect(locked).toBeVisible();
    await expect(locked.getByRole("heading")).toHaveText(
      `This lesson opens after you finish ${FIRST.title}`,
    );
    const back = locked.getByRole("link", { name: "Go to that lesson" });
    await expect(back).toHaveAttribute("href", lessonPath(FIRST.sessionId));

    // The browser logs the intended 403 as a console error; anything else must still fail.
    const unexpected = signedInDiagnostics.consoleErrors.filter(
      (line) => !/status of 403/.test(line),
    );
    expect(unexpected).toEqual([]);
    signedInDiagnostics.clear();

    await back.click();
    await expect(page).toHaveURL(new RegExp(`${lessonPath(FIRST.sessionId)}$`));
    await expect(page.getByTestId("tutor-message").first()).toBeVisible();
  });
});

test.describe("segmented lesson workspace at 390", () => {
  test("Lesson/Visual tab switcher switches panes cleanly while keeping the composer reachable", async ({
    signedInPage: page,
  }) => {
    await page.setViewportSize(VIEWPORTS.mobile);
    await openLesson(page, FIRST_ID);
    await expect(page.getByTestId("split-handle")).toBeHidden();

    const tabs = page.getByRole("tablist", { name: "Workspace view" });
    await expect(tabs).toBeVisible();
    const lessonTab = tabs.getByRole("tab", { name: "Lesson" });
    const visualTab = tabs.getByRole("tab", { name: "Visual" });
    await expect(lessonTab).toHaveAttribute("aria-selected", "true");
    await expect(visualTab).toHaveAttribute("aria-selected", "false");

    const chat = await boxOf(page, "chat-pane");
    const actions = await boxOf(page, "lesson-actions");
    for (const box of [chat, actions]) {
      expect(box.x).toBeGreaterThanOrEqual(-1);
      expect(box.x + box.width).toBeLessThanOrEqual(VIEWPORTS.mobile.width + 1);
    }

    const input = composerInput(page);
    await expect(input).toBeInViewport();
    const tutor = page.getByTestId("tutor-message");
    const start = await tutor.count();
    await input.fill("What is equity?");
    await sendButton(page).click();
    await expect(tutor).toHaveCount(start + 1);
    await expect(input).toBeInViewport();

    await visualTab.click();
    await expect(visualTab).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('section[data-pane="left"]')).toBeHidden();
    const visual = await boxOf(page, "visual-pane");
    expect(visual.x).toBeGreaterThanOrEqual(-1);
    expect(visual.x + visual.width).toBeLessThanOrEqual(VIEWPORTS.mobile.width + 1);

    await lessonTab.click();
    await expect(lessonTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("chat-pane")).toBeVisible();
    await expect(input).toBeInViewport();
  });
});
