/**
 * Real-backend (zero route mocking) E2E coverage for Class 1 v2_ladder workspace (#97, #98 AC #5):
 * - 1_00 clean wrap-up with zero Mastery Test CTA, 60fps local clinic math sync, and 1_01 unlock
 * - 1_02 3-rung progression (clinic -> accrual_vs_cash -> Coca-Cola three_statements), live 60fps
 *   control recompute, wrap-up practice + ReadinessCard Mastery Test handoff into /test/*
 * - All Class 1 foundations & illustrations lessons 1_00 through 1_04a render Visual-left /
 *   Chat-right with native A2UI VisualStage, interactive ControlGroup, quiet chrome, and zero leaks.
 */
import {
  assertNoHorizontalOverflow,
  expect,
  lessonPath,
  resetLearner,
  test,
  type E2EFixtures,
} from "./fixtures";
import { expectNoJargon, expectQuietHeader } from "./helpers/chrome";
import { boxOf, composerInput, openLesson, sendButton, stepPill, unlockAll } from "./helpers/lesson";

type Page = E2EFixtures["signedInPage"];

const TURN_URL = /\/api\/bff\/api\/lesson\/[^/]+\/turn(\/stream)?$/;
const LEAKED_ASSESSMENT_ENTITY_RE = /\b(google|alphabet|navistar)\b/i;
const RAW_ID_RE = /\b(?:concept|obj|item|beat|session|track)\.[a-z0-9_]/i;

const CLASS_1_OPENERS = [
  {
    sessionId: "session.1_00_preview",
    label: "1_00 Preview: Why Accounting Matters",
    expectedOpenerText: /Neighborhood Clinic|Ending Cash/i,
  },
  {
    sessionId: "session.1_01_financial_statements_overview",
    label: "1_01 Financial Statements Overview",
    expectedOpenerText: /Clinic|Ending Cash/i,
  },
  {
    sessionId: "session.1_02_income_statements",
    label: "1_02 Income Statements",
    expectedOpenerText: /Clinic|Accrual Profit/i,
  },
  {
    sessionId: "session.1_02a_income_statements_illustrations",
    label: "1_02a Income Statements: Illustrations",
    expectedOpenerText: /Peloton|PTON/i,
  },
  {
    sessionId: "session.1_03_balance_sheets",
    label: "1_03 Balance Sheets",
    expectedOpenerText: /Clinic|Total Assets/i,
  },
  {
    sessionId: "session.1_03a_balance_sheets_illustrations",
    label: "1_03a Balance Sheets: Illustrations",
    expectedOpenerText: /Peloton|PTON/i,
  },
  {
    sessionId: "session.1_04_cashflow_statements",
    label: "1_04 Cash Flow Statements",
    expectedOpenerText: /Clinic|Operating Cash Flow/i,
  },
  {
    sessionId: "session.1_04a_cashflow_statements_illustrations",
    label: "1_04a Cash Flow Statements: Illustrations",
    expectedOpenerText: /Netflix|NFLX/i,
  },
] as const;

async function expectValidVisualStage(page: Page, label: string): Promise<void> {
  const visualPane = page.getByTestId("visual-pane").filter({ visible: true });
  await expect(visualPane.locator("[data-visual-error]"), `${label}: zero A2UI error cards`).toHaveCount(0);
  const stage = visualPane.locator('[data-visual-primitive="VisualStage"][data-visual-mode="lesson"]').first();
  await expect(stage, `${label}: native A2UI VisualStage`).toBeVisible();
  await expect(
    stage.locator('[data-visual-primitive="ControlGroup"]').first(),
    `${label}: interactive ControlGroup`,
  ).toBeVisible();
}

async function expectFlippedTwoPaneGeometry(page: Page, label: string): Promise<void> {
  const visual = await boxOf(page, "visual-pane");
  const handle = await boxOf(page, "split-handle");
  const chat = await boxOf(page, "chat-pane");
  expect(visual.x + visual.width, `${label}: visual sits left of handle`).toBeLessThanOrEqual(handle.x + 1);
  expect(handle.x + handle.width, `${label}: handle sits left of chat`).toBeLessThanOrEqual(chat.x + 1);
}

async function expectNoLeaks(page: Page, label: string): Promise<void> {
  const bodyText = await page.evaluate(() => document.body.innerText);
  expect(bodyText, `${label}: no post-class assessment entity leaks`).not.toMatch(LEAKED_ASSESSMENT_ENTITY_RE);
  expect(bodyText, `${label}: no raw internal ids`).not.toMatch(RAW_ID_RE);
}

test.beforeEach(() => {
  resetLearner();
});

test.describe("Class 1 v2_ladder real-backend progression (#97 & #98)", () => {
  test("1_00 runs 3 rungs with instant local clinic math sync and wraps up cleanly with no Mastery Test", async ({
    signedInPage: page,
  }) => {
    let turnCalls = 0;
    page.on("request", (req) => {
      if (req.method() === "POST" && TURN_URL.test(req.url())) turnCalls += 1;
    });

    await openLesson(page, "session.1_00_preview");
    await expectFlippedTwoPaneGeometry(page, "1_00 R1");
    await expectValidVisualStage(page, "1_00 R1");
    await expect(stepPill(page)).toHaveText("Step 1 of 3");
    await expect(page.getByTestId("visual-pane")).toContainText("80,000 USD");

    // Advance R1 -> R2 (invoice_collection clinic scene).
    const nextButton = page.getByTestId("continue-button");
    await expect(nextButton).toBeEnabled();
    await nextButton.click();
    await expect(stepPill(page)).toHaveText("Step 2 of 3");
    await expectValidVisualStage(page, "1_00 R2");

    const visualPane = page.getByTestId("visual-pane");
    await expect(visualPane).toContainText("68,000 USD");

    // Local 60fps math sync: toggling Collect Billed Invoice Now updates Ending Cash with zero /turn calls.
    const turnsBeforeToggle = turnCalls;
    await visualPane.getByRole("switch", { name: "Collect Billed Invoice Now" }).click();
    await expect(visualPane).toContainText("69,000 USD");
    expect(turnCalls, "local clinic math toggle must not trigger LLM /turn").toBe(turnsBeforeToggle);

    // Advance R2 -> R3 -> clean wrap-up.
    await nextButton.click();
    await expect(stepPill(page)).toHaveText("Step 3 of 3");
    await expectValidVisualStage(page, "1_00 R3");

    await nextButton.click();
    const readiness = page.getByTestId("readiness-card").filter({ visible: true });
    await expect(readiness).toBeVisible();
    await expect(readiness.getByRole("heading", { name: "Lesson finished" })).toBeVisible();
    await expect(readiness.getByRole("button", { name: /Take the test/i })).toHaveCount(0);
    await expect(page.getByTestId("actions-start-test")).toHaveCount(0);

    const nextLesson = readiness.getByTestId("next-lesson-link");
    await expect(nextLesson).toBeVisible();
    await expect(nextLesson).toHaveAttribute("href", lessonPath("session.1_01_financial_statements_overview"));
    await expectNoJargon(page, "1_00 wrap-up");
    await expectNoLeaks(page, "1_00 wrap-up");
  });

  test("1_02 walks 3 rungs across clinic, accrual_vs_cash, and Coca-Cola three_statements into Mastery Test handoff", async ({
    signedInPage: page,
  }) => {
    let turnCalls = 0;
    page.on("request", (req) => {
      if (req.method() === "POST" && TURN_URL.test(req.url())) turnCalls += 1;
    });

    await unlockAll(page);
    await openLesson(page, "session.1_02_income_statements");
    await expectFlippedTwoPaneGeometry(page, "1_02 R1");
    await expectValidVisualStage(page, "1_02 R1");
    await expect(stepPill(page)).toHaveText("Step 1 of 3");

    const nextButton = page.getByTestId("continue-button");
    const visualPane = page.getByTestId("visual-pane");

    // R1 -> R2: accrual_vs_cash with live 60fps slider recompute.
    await nextButton.click();
    await expect(stepPill(page)).toHaveText("Step 2 of 3");
    await expectValidVisualStage(page, "1_02 R2");
    const equipSlider = visualPane.getByRole("slider", { name: "Q1 Equipment CapEx ($)" });
    await expect(equipSlider).toBeVisible();
    const beforeCapexText = await visualPane.innerText();
    const turnsBeforeAccrualDrag = turnCalls;
    await equipSlider.focus();
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () => (await visualPane.innerText()) !== beforeCapexText)
      .toBe(true);
    expect(turnCalls, "accrual_vs_cash slider must recompute locally without LLM /turn").toBe(
      turnsBeforeAccrualDrag,
    );

    // R2 -> R3: three_statements (Coca-Cola FY2019) with live 60fps revenue shock sync.
    await nextButton.click();
    await expect(stepPill(page)).toHaveText("Step 3 of 3");
    await expectValidVisualStage(page, "1_02 R3");
    await expect(visualPane).toContainText(/Coca-Cola/i);
    await expect(visualPane).toContainText(/\$37,266M|37,266/);
    const shockSlider = visualPane.getByRole("slider", { name: "Revenue Shock (%)" });
    await expect(shockSlider).toBeVisible();
    const turnsBeforeShock = turnCalls;
    await shockSlider.focus();
    await page.keyboard.press("ArrowRight");
    await expect(visualPane).toContainText("$39,129.3M");
    expect(turnCalls, "three_statements slider must recompute locally without LLM /turn").toBe(
      turnsBeforeShock,
    );

    // R3 -> Wrap-up: optional practice / check + ReadinessCard Mastery Test CTA.
    await nextButton.click();
    const practiceOrCheck = page
      .locator('[data-testid="optional-practice-card"], [data-testid="check-card"]')
      .filter({ visible: true });
    await expect(practiceOrCheck.first()).toBeVisible();

    const readiness = page.getByTestId("readiness-card").filter({ visible: true });
    await expect(readiness).toBeVisible();
    await expect(readiness.getByRole("heading", { name: "You're ready for a short test" })).toBeVisible();
    const takeTest = readiness.getByRole("button", { name: "Take the test", exact: true });
    await expect(takeTest).toBeEnabled();

    await takeTest.click();
    await expect(page).toHaveURL(/\/test\/[^/?#]+$/);
    await expect(
      page.getByRole("heading", { level: 1, name: /Short test ·\s*(?:\d+\.\s*)?Income Statements/i }),
    ).toBeVisible();
    await expectNoJargon(page, "1_02 Mastery Test handoff");
    await expectNoLeaks(page, "1_02 Mastery Test handoff");
  });

  test("Class 1 lessons 1_00 through 1_04a open cleanly with Visual-left A2UI stages, quiet chrome, and zero leaks", async ({
    signedInPage: page,
  }) => {
    await unlockAll(page);

    for (const lesson of CLASS_1_OPENERS) {
      const response = await page.goto(lessonPath(lesson.sessionId));
      expect(response?.status(), `${lesson.label} HTTP status`).toBe(200);
      await expect(page.getByTestId("tutor-message").first(), `${lesson.label} tutor message`).toBeVisible();
      await expect(stepPill(page), `${lesson.label} step pill`).toHaveText("Step 1 of 3");

      await expectFlippedTwoPaneGeometry(page, lesson.label);
      await expectValidVisualStage(page, lesson.label);
      await expect(page.getByTestId("visual-pane"), `${lesson.label} opener visual`).toContainText(
        lesson.expectedOpenerText,
      );
      await expect(composerInput(page)).toBeVisible();
      await expect(sendButton(page)).toBeVisible();

      await expectQuietHeader(page, { signedIn: true, label: lesson.label });
      await expectNoJargon(page, lesson.label);
      await expectNoLeaks(page, lesson.label);
      await assertNoHorizontalOverflow(page, `${lesson.label} desktop`);
    }
  });
});
