/**
 * Ticket #99 E2E verification for Class 1 v2_ladder lessons:
 * - 1_05 Accounting Inconsistencies (accounting_cleanup: Amgen 5-yr R&D, pre/post-ASC 842 toggle, Nordstrom)
 * - 1_05a Accounting Inconsistencies: Illustrations (Amgen 10-yr R&D single-company R1-R2; Nordstrom post-ASC 842 R3)
 * - 1_06 Financial Ratios (ratio_stress: Coca-Cola baseline + -10%/+200 bps stress + ROIC decomposition)
 * - 1_06a Financial Ratios: Illustrations (Coca-Cola R1-R2; Netflix -20%/+200 bps contrast R3; critical Lab 1.2 handoff)
 *
 * Ready to run against the live v2 lesson runtime once #97/#98 UI lands.
 */
import {
  assertNoHorizontalOverflow,
  expect,
  lessonPath,
  resetLearner,
  test,
  VIEWPORTS,
  type E2EFixtures,
} from "./fixtures";
import { expectNoJargon, expectQuietHeader } from "./helpers/chrome";
import { boxOf, composerInput, sendButton, stepPill, unlockAll } from "./helpers/lesson";

type Page = E2EFixtures["signedInPage"];

const TICKET_99_LESSONS = [
  {
    sessionId: "session.1_05_accounting_inconsistencies",
    label: "1_05 Accounting Inconsistencies",
    expectedHeading: /Accounting Inconsistencies/i,
    expectedOpenerText: /Amgen/i,
  },
  {
    sessionId: "session.1_05a_accounting_inconsistencies_illustrations",
    label: "1_05a Accounting Inconsistencies: Illustrations",
    expectedHeading: /Accounting Inconsistencies/i,
    expectedOpenerText: /Amgen/i,
  },
  {
    sessionId: "session.1_06_financial_ratios",
    label: "1_06 Financial Ratios",
    expectedHeading: /Financial Ratios/i,
    expectedOpenerText: /Coca-Cola/i,
  },
  {
    sessionId: "session.1_06a_financial_ratios_illustrations",
    label: "1_06a Financial Ratios: Illustrations",
    expectedHeading: /Financial Ratios/i,
    expectedOpenerText: /Coca-Cola/i,
  },
] as const;

const LEAKED_ASSESSMENT_ENTITY_RE = /\b(google|alphabet|navistar)\b/i;

async function openV2Lesson(page: Page, sessionId: string): Promise<void> {
  const response = await page.goto(lessonPath(sessionId));
  expect(response?.status(), `${sessionId} HTTP status`).toBe(200);
  await expect(page.getByTestId("chat-pane")).toBeVisible();
  await expect(page.getByTestId("visual-pane")).toBeVisible();
  await expect(page.getByTestId("tutor-message").first()).toBeVisible();
  await expect(stepPill(page)).toHaveText(/Step \d+ of 3/);
}

async function expectNoAssessmentLeaks(page: Page, label: string): Promise<void> {
  const bodyText = await page.evaluate(() => document.body.innerText);
  expect(bodyText, `${label}: must not leak Google/Alphabet/Navistar post-class entities`).not.toMatch(
    LEAKED_ASSESSMENT_ENTITY_RE,
  );
}

async function expectValidLessonVisualStage(page: Page, label: string): Promise<void> {
  const visualPane = page.getByTestId("visual-pane");
  await expect(visualPane.locator("[data-visual-error]"), `${label}: zero A2UI error cards`).toHaveCount(0);
  const stage = visualPane.locator('[data-visual-primitive="VisualStage"][data-visual-mode="lesson"]').first();
  await expect(stage, `${label}: native A2UI VisualStage`).toBeVisible();
  const controlGroups = stage.locator('[data-visual-primitive="ControlGroup"]');
  await expect(controlGroups.first(), `${label}: interactive ControlGroup`).toBeVisible();
}

test.beforeEach(() => {
  resetLearner();
});

test.describe("Class 1 v2_ladder lessons (#99): 1_05, 1_05a, 1_06, 1_06a", () => {
  for (const lesson of TICKET_99_LESSONS) {
    test(`${lesson.label} opens cleanly at 1440px with A2UI stage, quiet chrome, and zero leaks`, async ({
      signedInPage: page,
    }) => {
      await unlockAll(page);
      await openV2Lesson(page, lesson.sessionId);

      // Flipped two-pane desktop geometry: visual stage left of split handle left of chat pane.
      const visual = await boxOf(page, "visual-pane");
      const handle = await boxOf(page, "split-handle");
      const chat = await boxOf(page, "chat-pane");
      expect(visual.x + visual.width).toBeLessThanOrEqual(handle.x + 1);
      expect(handle.x + handle.width).toBeLessThanOrEqual(chat.x + 1);

      await expectValidLessonVisualStage(page, lesson.label);
      await expect(page.getByTestId("lesson-breadcrumb-trigger")).toContainText(lesson.expectedHeading);
      await expect(page.getByTestId("visual-pane")).toContainText(lesson.expectedOpenerText);
      await expect(page.getByTestId("chat-pane")).toBeVisible();
      await expect(composerInput(page)).toBeVisible();
      await expect(sendButton(page)).toBeVisible();

      await expectQuietHeader(page, { signedIn: true, label: lesson.label });
      await expectNoJargon(page, lesson.label);
      await expectNoAssessmentLeaks(page, lesson.label);
      await assertNoHorizontalOverflow(page, `${lesson.label} desktop`);
    });
  }

  test("1_05a opens on Amgen 10-yr R&D and transitions to Nordstrom post-ASC 842 on Rung 3 without double-counting", async ({
    signedInPage: page,
  }) => {
    await unlockAll(page);
    await openV2Lesson(page, "session.1_05a_accounting_inconsistencies_illustrations");

    const visualPane = page.getByTestId("visual-pane");
    await expectValidLessonVisualStage(page, "1_05a R1");
    await expect(visualPane).toContainText(/Amgen/i);
    await expect(visualPane).toContainText(/13,283\.6|6,929\.9/);
    await expectNoAssessmentLeaks(page, "1_05a R1");

    // Advance R1 -> R2 -> R3 through the lesson actions control.
    const nextButton = page.getByTestId("continue-button");
    await expect(nextButton).toBeVisible();
    await nextButton.click();
    await expect(stepPill(page)).toHaveText(/Step 2 of 3/);
    await expectValidLessonVisualStage(page, "1_05a R2");
    await expect(visualPane).toContainText(/Amgen/i);

    await nextButton.click();
    await expect(stepPill(page)).toHaveText(/Step 3 of 3/);
    await expectValidLessonVisualStage(page, "1_05a R3");
    await expect(visualPane).toContainText(/Nordstrom/i);
    await expect(visualPane).toContainText(/4,795/);
    await expectNoJargon(page, "1_05a R3");
    await expectNoAssessmentLeaks(page, "1_05a R3");
  });

  test("1_06a walks Coca-Cola R1-R2 into Netflix R3 stress contrast and unlocks mastery test handoff", async ({
    signedInPage: page,
  }) => {
    await unlockAll(page);
    await openV2Lesson(page, "session.1_06a_financial_ratios_illustrations");

    const visualPane = page.getByTestId("visual-pane");
    await expectValidLessonVisualStage(page, "1_06a R1");
    await expect(visualPane).toContainText(/Coca-Cola/i);
    await expect(visualPane).toContainText(/27\.06|15\.95|10\.66/);

    const nextButton = page.getByTestId("continue-button");
    await nextButton.click();
    await expect(stepPill(page)).toHaveText(/Step 2 of 3/);
    await expectValidLessonVisualStage(page, "1_06a R2");
    await expect(visualPane).toContainText(/Coca-Cola/i);
    await expect(visualPane).toContainText(/20\.89|10\.46|3\.67/);

    await nextButton.click();
    await expect(stepPill(page)).toHaveText(/Step 3 of 3/);
    await expectValidLessonVisualStage(page, "1_06a R3");
    await expect(visualPane).toContainText(/Netflix/i);
    await expect(visualPane).toContainText(/-3\.41|-2\.87|-0\.6/);

    // Complete Rung 3 into wrap-up to unlock the Mastery Test handoff card.
    await expect(nextButton).toBeEnabled();
    await nextButton.click();
    const readiness = page.getByTestId("readiness-card").filter({ visible: true });
    await expect(readiness).toBeVisible();
    await expect(readiness.getByRole("heading", { name: "You're ready for a short test" })).toBeVisible();
    await expect(readiness.getByRole("button", { name: "Take the test", exact: true })).toBeEnabled();
    await expectNoJargon(page, "1_06a R3");
    await expectNoAssessmentLeaks(page, "1_06a R3");
  });

  test("1_05 and 1_06a stay overflow-free on mobile 390px viewport", async ({ signedInPage: page }) => {
    await unlockAll(page);
    await page.setViewportSize(VIEWPORTS.mobile);

    for (const sessionId of [
      "session.1_05_accounting_inconsistencies",
      "session.1_06a_financial_ratios_illustrations",
    ]) {
      const response = await page.goto(lessonPath(sessionId));
      expect(response?.status(), `${sessionId} mobile status`).toBe(200);
      await expect(page.getByTestId("tutor-message").first()).toBeVisible();
      await expect(stepPill(page)).toHaveText(/Step \d+ of 3/);
      await assertNoHorizontalOverflow(page, `${sessionId} mobile`);
      await expectNoJargon(page, `${sessionId} mobile`);
    }
  });

  test("Classes 2-7 v1_beats lesson continues to render alongside Class 1 v2_ladder lessons", async ({
    signedInPage: page,
  }) => {
    await unlockAll(page);
    const response = await page.goto(lessonPath("session.2_00_preview"));
    expect(response?.status()).toBe(200);
    await expect(page.getByTestId("chat-pane")).toBeVisible();
    await expect(page.getByTestId("visual-pane")).toBeVisible();
    await expect(page.getByTestId("tutor-message").first()).toBeVisible();
    await expect(stepPill(page)).toHaveText(/Step \d+ of 3/);
    await expectNoJargon(page, "Class 2 v1_beats non-regression");
  });
});
