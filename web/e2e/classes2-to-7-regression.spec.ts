/**
 * Permanent browser non-regression suite for Classes 2–7 (legacy `v1_beats` lessons,
 * interactive legacy `WidgetRenderer` mounts, state persistence across clean reload,
 * and Class 7 `7_00` live 76-concept Concept Map + `/map`).
 *
 * `signedInPage` automatically enforces zero console errors, zero page errors,
 * zero React hydration/key warnings, and zero HTTP >= 400 responses via `PageDiagnostics`.
 */
import { expect, resetLearner, test } from "./fixtures";
import { expectNoJargon, expectQuietHeader } from "./helpers/chrome";
import { openLesson, passStepAndContinue, stepPill, unlockAll } from "./helpers/lesson";

const GAMIFICATION_RE = /\b(streak|streaks|badge|badges|reward\s+points?|leaderboard|leaderboards|countdown|xp)\b/i;
const RAW_ID_RE = /\b(track|module|session|lesson|obj|beat|concept|item|asmt|lab|brief)\.[a-z0-9][a-z0-9_]+\b/;

test.beforeEach(() => {
  resetLearner();
});

async function waitForWidgetEventPost(
  page: Parameters<typeof openLesson>[0],
  action: () => Promise<void>,
): Promise<void> {
  const responsePromise = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      res.url().includes("/api/bff/api/widgets/events") &&
      res.status() === 201,
  );
  await action();
  const res = await responsePromise;
  expect(res.status(), "widget event persistence status").toBe(201);
}

test.describe("Classes 2–7 (v1_beats) non-regression", () => {
  test("Class 2 (v1_beats) mounts legacy RatioDrilldown & MultiplesComparator interactively and survives clean reload", async ({
    signedInPage: page,
  }) => {
    const sessionId = "session.2_01_statistics_101";
    await unlockAll(page);
    await openLesson(page, sessionId);

    const visualPane = page.getByTestId("visual-pane");
    const ratioWidget = visualPane.locator('[data-widget="RatioDrilldown"]');
    await expect(ratioWidget).toBeVisible();
    await expect(visualPane.locator("[data-widget-error]")).toHaveCount(0);
    await expect(visualPane.locator("[data-sync-error]")).toHaveCount(0);

    // Interact with RatioDrilldown tabs & stress slider and verify persistence to /api/widgets/events.
    const grossMarginTab = ratioWidget.getByRole("tab", { name: "Gross Margin", exact: true });
    await waitForWidgetEventPost(page, () => grossMarginTab.click());
    await expect(grossMarginTab).toHaveAttribute("aria-selected", "true");

    const stressSlider = ratioWidget.getByRole("slider", { name: "Numerator Stress (%)" });
    await expect(stressSlider).toBeVisible();
    const initialStress = Number(await stressSlider.inputValue());
    const stressStep = Number((await stressSlider.getAttribute("step")) ?? "5");
    await waitForWidgetEventPost(page, async () => {
      await stressSlider.focus();
      await page.keyboard.press("ArrowLeft");
    });
    const stressedValue = String(initialStress - stressStep);
    await expect(stressSlider).toHaveValue(stressedValue);

    // Reload Step 1 and confirm persisted RatioDrilldown state survives cleanly.
    await page.reload();
    await expect(page.getByTestId("tutor-message").first()).toBeVisible();
    await expect(stepPill(page)).toHaveText(/Step 1 of 3/);
    await expect(ratioWidget).toBeVisible();
    await expect(visualPane.locator("[data-widget-error]")).toHaveCount(0);
    await expect(ratioWidget.getByRole("tab", { name: "Gross Margin", exact: true })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(ratioWidget.getByRole("slider", { name: "Numerator Stress (%)" })).toHaveValue(stressedValue);

    // Pass Step 1 check & advance to Step 2 (MultiplesComparator).
    await passStepAndContinue(page, sessionId, 0);
    const multiplesWidget = visualPane.locator('[data-widget="MultiplesComparator"]');
    await expect(multiplesWidget).toBeVisible();
    await expect(visualPane.locator("[data-widget-error]")).toHaveCount(0);

    const evEbitdaTab = multiplesWidget.getByRole("tab", { name: /EV\/EBITDA/i });
    await waitForWidgetEventPost(page, () => evEbitdaTab.click());
    await expect(evEbitdaTab).toHaveAttribute("aria-selected", "true");

    // Reload Step 2 and confirm Step 2 + MultiplesComparator state survive cleanly.
    await page.reload();
    await expect(page.getByTestId("tutor-message").last()).toBeVisible();
    await expect(stepPill(page)).toHaveText(/Step 2 of 3/);
    await expect(multiplesWidget).toBeVisible();
    await expect(visualPane.locator("[data-widget-error]")).toHaveCount(0);
    await expect(multiplesWidget.getByRole("tab", { name: /EV\/EBITDA/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await expectNoJargon(page, "Class 2 v1_beats lesson");
    const bodyText = (await page.locator("#main-content").textContent()) ?? "";
    expect(bodyText).not.toMatch(GAMIFICATION_RE);
    expect(bodyText).not.toMatch(RAW_ID_RE);
  });

  test("Class 5 (Valuation, v1_beats) mounts ValuationModel interactively, recomputes value, and survives clean reload", async ({
    signedInPage: page,
  }) => {
    const sessionId = "session.5_01_intro_to_valuation";
    await unlockAll(page);
    await openLesson(page, sessionId);

    const visualPane = page.getByTestId("visual-pane");
    const valuationWidget = visualPane.locator('[data-widget="ValuationModel"]');
    await expect(valuationWidget).toBeVisible();
    await expect(visualPane.locator("[data-widget-error]")).toHaveCount(0);
    await expect(visualPane.locator("[data-sync-error]")).toHaveCount(0);

    const valueTile = valuationWidget.getByTestId("valuation-value-per-share");
    await expect(valueTile).toBeVisible();
    const beforeValue = (await valueTile.textContent())?.trim() ?? "";
    expect(beforeValue).not.toBe("");

    const waccSlider = valuationWidget.getByRole("slider", { name: "WACC (%)" });
    await expect(waccSlider).toBeVisible();
    const startWacc = Number(await waccSlider.inputValue());
    const waccStep = Number((await waccSlider.getAttribute("step")) ?? "0.1");
    await waitForWidgetEventPost(page, async () => {
      await waccSlider.focus();
      await page.keyboard.press("ArrowRight");
    });
    const expectedWacc = Number((startWacc + waccStep).toFixed(2));
    await expect.poll(async () => Number(await waccSlider.inputValue())).toBeCloseTo(expectedWacc, 2);
    const afterValue = (await valueTile.textContent())?.trim() ?? "";
    expect(afterValue, "Higher WACC should change intrinsic value per share").not.toBe(beforeValue);

    await page.reload();
    await expect(page.getByTestId("tutor-message").first()).toBeVisible();
    await expect(stepPill(page)).toHaveText(/Step 1 of 3/);
    await expect(valuationWidget).toBeVisible();
    await expect(visualPane.locator("[data-widget-error]")).toHaveCount(0);
    await expect.poll(async () => Number(await waccSlider.inputValue())).toBeCloseTo(expectedWacc, 2);

    await expectNoJargon(page, "Class 5 ValuationModel lesson");
    const bodyText = (await page.locator("#main-content").textContent()) ?? "";
    expect(bodyText).not.toMatch(GAMIFICATION_RE);
    expect(bodyText).not.toMatch(RAW_ID_RE);
  });

  test("Class 7 (7_00) live Concept Map lesson renders CashFlowWaterfall -> live 76-concept ConceptMap and survives clean reload", async ({
    signedInPage: page,
  }) => {
    const sessionId = "session.7_00_class_overview";
    await unlockAll(page);
    await openLesson(page, sessionId);

    // Step 1: legacy CashFlowWaterfall renders interactively via WidgetRenderer.
    const visualPane = page.getByTestId("visual-pane");
    const waterfallWidget = visualPane.locator('[data-widget="CashFlowWaterfall"]');
    await expect(waterfallWidget).toBeVisible();
    await expect(visualPane.locator("[data-widget-error]")).toHaveCount(0);

    const marginSlider = waterfallWidget.getByRole("slider", { name: "Operating Margin (%)" });
    await expect(marginSlider).toBeVisible();
    await waitForWidgetEventPost(page, async () => {
      await marginSlider.focus();
      await page.keyboard.press("ArrowRight");
    });

    // Advance to Step 2: live 76-concept Concept Map across all 7 classes.
    await passStepAndContinue(page, sessionId, 0);
    const mapWidget = visualPane.locator('[data-widget="ConceptMap"]');
    await expect(mapWidget).toBeVisible();
    await expect(visualPane.locator("[data-widget-error]")).toHaveCount(0);
    await expect(visualPane.locator("[data-sync-error]")).toHaveCount(0);
    await expect(mapWidget).toContainText("76 concepts · 67 cross-track links");
    await expect(mapWidget).toContainText("Showing 76 of 76");

    // All 7 course track filters are present.
    const trackGroup = mapWidget.getByRole("group", { name: "Track filter" });
    for (let n = 1; n <= 7; n += 1) {
      await expect(trackGroup.getByRole("button", { name: new RegExp(`^Track ${n}:`) })).toBeVisible();
    }

    // Fresh learner must have 0 Solid concepts (proves live hydration, never static fixture).
    const statusGroup = mapWidget.getByRole("group", { name: "Mastery status filter" });
    await statusGroup.getByRole("button", { name: "Solid", exact: true }).click();
    await expect(mapWidget).toContainText("Showing 0 of 76");
    await statusGroup.getByRole("button", { name: "All", exact: true }).click();
    await expect(mapWidget).toContainText("Showing 76 of 76");

    // Toggle cross-track weave and confirm persistence across clean reload.
    const crossTrackBtn = mapWidget.getByRole("button", { name: /Cross-track weave only/i });
    await waitForWidgetEventPost(page, () => crossTrackBtn.click());
    await expect(crossTrackBtn).toHaveAttribute("aria-pressed", "true");
    await expect(mapWidget).not.toContainText("Showing 76 of 76");

    await page.reload();
    await expect(page.getByTestId("tutor-message").last()).toBeVisible();
    await expect(stepPill(page)).toHaveText(/Step 2 of 3/);
    await expect(mapWidget).toBeVisible();
    await expect(visualPane.locator("[data-widget-error]")).toHaveCount(0);
    await expect(mapWidget).toContainText("76 concepts · 67 cross-track links");
    await expect(mapWidget.getByRole("button", { name: /Cross-track weave only/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await expectNoJargon(page, "Class 7 7_00 live ConceptMap");
    const lessonText = (await page.locator("#main-content").textContent()) ?? "";
    expect(lessonText).not.toMatch(GAMIFICATION_RE);
    expect(lessonText).not.toMatch(RAW_ID_RE);

    // Standalone /map surface also renders cleanly and survives reload.
    const mapRes = await page.goto("/map");
    expect(mapRes?.status()).toBe(200);
    const standaloneMap = page.locator('[data-widget="ConceptMap"]');
    await expect(standaloneMap).toBeVisible();
    await expect(standaloneMap).toContainText("76 concepts · 67 cross-track links");
    await page.reload();
    await expect(standaloneMap).toBeVisible();
    await expect(standaloneMap).toContainText("76 concepts · 67 cross-track links");
    await expectQuietHeader(page, { signedIn: true, label: "standalone /map" });
    await expectNoJargon(page, "standalone /map");
  });
});
