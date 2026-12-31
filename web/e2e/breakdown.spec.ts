/**
 * Interactive Tutor Breakdowns & Clean Sources Drawer E2E suite (SPEC-v4 §§6, 9, 12.2).
 *
 * Proves offline (RAGBOT_OFFLINE=1):
 * 1. Explicit "Break this down" streams 5-frame SSE, renders a compiled Breakdown <SceneView>
 *    inside VisualPane (strictly one live widget), auto-activates the Breakdown tab in
 *    VisualStageBar, mutes FormulaCard's live-sync pill, supports ArrowLeft/ArrowRight/Escape
 *    switching while preserving independent lesson & breakdown slider positions, and shows an
 *    "Open breakdown" jump button in the thread.
 * 2. Automatic `lost_twice` breakdown triggers on repeated confused questions.
 * 3. Saving a breakdown widget shows the WCAG 2.2.1 persistent confirmation bar (no auto-dismiss;
 *    dismisses on Close × or Escape).
 * 4. Mobile 390×844 Step 4 WrapUp hides `.pl-picture` until the learner opens a Step 3 breakdown
 *    (`data-breakdown="true"`), and stays free of horizontal overflow at 390×844 and 320×568.
 * 5. Clean Sources drawer opens from both the VisualPane header pill and a thread citation button
 *    with zero `~MM:SS` timestamps, zero YouTube links, and zero iframes.
 */
import { NOTEBOOK } from "@/copy/notebook";
import { PLAYER } from "@/copy/player";

import {
  answerStep,
  assertNoHorizontalOverflow,
  expect,
  expectStep,
  expectWrapUp,
  goOn,
  lessonPath,
  lessonWords,
  resetLearner,
  test,
  unlockAll,
  VIEWPORTS,
  type Page,
} from "./fixtures";
import { expectNoJargon } from "./helpers/chrome";

const WACC_LESSON = "session.4_13_hurdle_rates_weights_and_wacc";
const STATEMENTS_LESSON = "session.1_01_financial_statements_overview";
const BREAKDOWN_TITLE = "A simple $100 split";

const YOUTUBE_RE = /youtube\.com|youtu\.be/i;
const TIMESTAMP_RE = /~\d{1,2}:\d{2}|\[\d{1,2}:\d{2}\]/;

async function setSlider(page: Page, label: string, value: string): Promise<void> {
  const slider = page.getByRole("slider", { name: label });
  await expect(slider).toBeVisible();
  await slider.fill(value);
  await slider.blur();
  await expect(slider).toHaveValue(value);
}

test.describe("Interactive breakdowns and clean Sources drawer", () => {
  test.beforeEach(() => {
    resetLearner();
  });

  test("explicit Break this down streams 5-frame SSE, switches tabs with keyboard preserving positions, and mutes FormulaCard sync", async ({
    signedInPage: page,
  }) => {
    await unlockAll(page);
    await page.goto(`${lessonPath(WACC_LESSON)}?step=2`);
    await expectStep(page, WACC_LESSON, 2);

    // Move the Lesson Widget slider so we can verify independent state persistence across tabs.
    const lessonSliderLabel = "Price of its 10 million shares";
    await setSlider(page, lessonSliderLabel, "40");

    // FormulaCard live-sync pill starts active (not muted) on the Lesson Widget layer.
    const liveSync = page.getByTestId("formula-live-sync");
    await expect(liveSync).toBeVisible();
    await expect(liveSync).toHaveAttribute("data-muted", "false");

    // Trigger explicit Breakdown and capture the SSE stream response.
    const streamResponsePromise = page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname ===
          `/api/bff/api/classroom/${encodeURIComponent(WACC_LESSON)}/ask`,
    );

    const breakdownButton = page.getByTestId("breakdown-action-button");
    await expect(breakdownButton).toBeVisible();
    await breakdownButton.click();

    const streamRes = await streamResponsePromise;
    expect(streamRes.status(), "SSE stream status").toBe(200);
    expect(streamRes.headers()["content-type"] ?? "", "SSE content-type").toContain(
      "text/event-stream",
    );
    const sseBody = await streamRes.text();
    const frameCount = (sseBody.match(/^event:\s*\w+/gm) ?? []).length;
    expect(frameCount, "5-frame SSE protocol (ack/status/delta/final)").toBeGreaterThanOrEqual(5);
    expect(sseBody).toContain("event: ack");
    expect(sseBody).toContain("event: status");
    expect(sseBody).toContain("event: delta");
    expect(sseBody).toContain("event: final");

    // VisualStageBar auto-activates Breakdown; strictly ONE live <SceneView> exists in VisualPane.
    const visualPane = page.getByTestId("visual-pane");
    const lessonTab = page.getByTestId("stage-tab-lesson");
    const breakdownTab = page.getByTestId("stage-tab-breakdown");
    await expect(breakdownTab).toHaveAttribute("aria-selected", "true");
    await expect(lessonTab).toHaveAttribute("aria-selected", "false");
    await expect(visualPane.locator(".scene")).toHaveCount(1);
    await expect(visualPane.getByRole("heading", { name: BREAKDOWN_TITLE })).toBeVisible();

    // FormulaCard stays synced to the Lesson Widget with a muted "Lesson widget:" prefix.
    await expect(liveSync).toHaveAttribute("data-muted", "true");
    await expect(liveSync).toContainText(`${PLAYER.formulaLessonWidgetPrefix}:`);

    // Thread shows the "Open breakdown" jump button (never a second live widget in chat).
    const openBreakdownBtn = page.getByTestId("open-breakdown-button");
    await expect(openBreakdownBtn).toBeVisible();
    await expect(openBreakdownBtn).toContainText(PLAYER.openBreakdown);
    await expect(page.locator(".pl-thread .scene")).toHaveCount(0);

    // Move the breakdown slider so we prove both widgets preserve positions independently.
    const breakdownSliderLabel = "Amount taken out";
    await setSlider(page, breakdownSliderLabel, "60");

    // Keyboard: ArrowLeft switches to Lesson Widget preserving slider=40.
    await breakdownTab.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(lessonTab).toHaveAttribute("aria-selected", "true");
    await expect(lessonTab).toBeFocused();
    await expect(visualPane.locator(".scene")).toHaveCount(1);
    await expect(page.getByRole("slider", { name: lessonSliderLabel })).toHaveValue("40");
    await expect(liveSync).toHaveAttribute("data-muted", "false");

    // Keyboard: ArrowRight switches back to Breakdown preserving slider=60.
    await page.keyboard.press("ArrowRight");
    await expect(breakdownTab).toHaveAttribute("aria-selected", "true");
    await expect(breakdownTab).toBeFocused();
    await expect(visualPane.locator(".scene")).toHaveCount(1);
    await expect(page.getByRole("slider", { name: breakdownSliderLabel })).toHaveValue("60");

    // Keyboard: Escape returns from Breakdown to Lesson Widget preserving slider=40.
    await page.keyboard.press("Escape");
    await expect(lessonTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("slider", { name: lessonSliderLabel })).toHaveValue("40");

    // Clicking "Open breakdown" in the thread switches back to Breakdown with slider=60 intact.
    await openBreakdownBtn.click();
    await expect(breakdownTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("slider", { name: breakdownSliderLabel })).toHaveValue("60");

    await expectNoJargon(page, "lesson 4_13 breakdown");
  });

  test("automatic lost_twice breakdown triggers on repeated confused questions", async ({
    signedInPage: page,
  }) => {
    await unlockAll(page);
    await page.goto(lessonPath(STATEMENTS_LESSON));
    await expectStep(page, STATEMENTS_LESSON, 1);

    const askBox = page.getByRole("textbox", { name: PLAYER.ask });
    const sendButton = page.getByRole("button", { name: PLAYER.send });

    // First confused question: routine tutor reply, no automatic breakdown yet.
    await askBox.fill("I don't understand this at all");
    await sendButton.click();
    await expect(page.getByTestId("tutor-message")).toHaveCount(1);
    await expect(page.getByTestId("stage-tab-breakdown")).toHaveCount(0);

    // Second confused question: lost_twice triggers automatic Breakdown Widget.
    await askBox.fill("I still don't get it");
    await sendButton.click();
    await expect(page.getByTestId("tutor-message")).toHaveCount(2);

    const breakdownTab = page.getByTestId("stage-tab-breakdown");
    await expect(breakdownTab).toBeVisible();
    await expect(breakdownTab).toHaveAttribute("aria-selected", "true");
    await expect(
      page.getByTestId("visual-pane").getByRole("heading", { name: BREAKDOWN_TITLE }),
    ).toBeVisible();
    await expect(page.getByTestId("open-breakdown-button")).toHaveCount(1);
  });

  test("saving a breakdown shows a WCAG 2.2.1 persistent confirmation bar that closes on × or Escape", async ({
    signedInPage: page,
  }) => {
    await unlockAll(page);
    await page.goto(`${lessonPath(WACC_LESSON)}?step=2`);
    await expectStep(page, WACC_LESSON, 2);

    await page.getByTestId("breakdown-action-button").click();
    await expect(page.getByTestId("stage-tab-breakdown")).toHaveAttribute("aria-selected", "true");

    // Progressive Save is immediately visible on a Breakdown Widget.
    const saveButton = page.getByTestId("save-widget-button");
    await expect(saveButton).toBeVisible();

    const savePost = page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname === "/api/bff/api/saved-widgets",
    );
    await saveButton.click();
    expect((await savePost).status(), "POST /api/saved-widgets").toBe(201);

    const confirmation = page.getByTestId("save-widget-confirmation");
    await expect(confirmation).toBeVisible();
    await expect(confirmation).toHaveAttribute("role", "status");
    await expect(confirmation).toContainText(PLAYER.savedToNotebook);
    await expect(page.getByTestId("save-add-note-button")).toBeVisible();
    await expect(page.getByTestId("save-open-notebook-link")).toHaveAttribute(
      "href",
      /\/notebook\?.*open=/,
    );

    const dismissButton = page.getByTestId("save-dismiss-button");
    const dismissBox = await dismissButton.boundingBox();
    expect(dismissBox?.width ?? 0, "dismiss target width >= 44px").toBeGreaterThanOrEqual(44);
    expect(dismissBox?.height ?? 0, "dismiss target height >= 44px").toBeGreaterThanOrEqual(44);

    // WCAG 2.2.1: must NOT auto-dismiss after waiting.
    await page.waitForTimeout(1500);
    await expect(confirmation).toBeVisible();

    // Dismiss via × button.
    await dismissButton.click();
    await expect(confirmation).toHaveCount(0);

    // Move slider to create a distinct state, save again, and dismiss via Escape.
    await setSlider(page, "Amount taken out", "70");
    const secondSavePost = page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname === "/api/bff/api/saved-widgets",
    );
    await saveButton.click();
    expect((await secondSavePost).status(), "second POST /api/saved-widgets").toBe(201);
    await expect(confirmation).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(confirmation).toHaveCount(0);
    // Escape dismissed the notice without leaving the Breakdown tab.
    await expect(page.getByTestId("stage-tab-breakdown")).toHaveAttribute("aria-selected", "true");
  });

  test("mobile 390×844 Step 4 WrapUp reveals breakdown via data-breakdown='true' and stays overflow-free at 320×568", async ({
    signedInPage: page,
  }) => {
    await page.setViewportSize(VIEWPORTS.mobile);
    await unlockAll(page);
    await page.goto(`${lessonPath(WACC_LESSON)}?step=3`);
    await expectStep(page, WACC_LESSON, 3);

    // Create a breakdown on Step 3 and verify mobile stage footer + Save button.
    await page.getByTestId("breakdown-action-button").click();
    await expect(page.getByTestId("stage-tab-breakdown")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("visual-stage-footer")).toBeVisible();
    await expect(page.getByTestId("save-widget-button-mobile")).toBeVisible();
    await assertNoHorizontalOverflow(page, "390x844 Step 3 breakdown");

    // Complete Step 3 and advance to Step 4 WrapUp.
    await answerStep(page, WACC_LESSON, 3, "correct");
    await goOn(page);
    await expectWrapUp(page);

    const room = page.locator(".pl-room");
    const pictureStage = page.locator(".pl-picture");
    await expect(room).toHaveAttribute("data-step", "4");
    await expect(room).not.toHaveAttribute("data-breakdown", "true");
    await expect(pictureStage).toBeHidden();

    // Tapping "Open breakdown" in Step 4's carried-over Step 3 thread reveals the breakdown widget.
    const openBreakdown = page.getByTestId("open-breakdown-button");
    await expect(openBreakdown).toBeVisible();
    await openBreakdown.click();

    await expect(room).toHaveAttribute("data-breakdown", "true");
    await expect(pictureStage).toBeVisible();
    await expect(
      page.getByTestId("visual-pane").getByRole("heading", { name: BREAKDOWN_TITLE }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page, "390x844 Step 4 WrapUp breakdown");

    // Reflow at 320×568 (WCAG 1.4.10) on Step 4 breakdown and on Step 1 breakdown.
    await page.setViewportSize({ width: 320, height: 568 });
    await assertNoHorizontalOverflow(page, "320x568 Step 4 WrapUp breakdown");

    await page.goto(`${lessonPath(WACC_LESSON)}?step=1`);
    await expectStep(page, WACC_LESSON, 1);
    await page.getByTestId("breakdown-action-button").click();
    await expect(page.getByTestId("stage-tab-breakdown")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("save-widget-button-mobile")).toBeVisible();
    await assertNoHorizontalOverflow(page, "320x568 Step 1 breakdown");
  });

  test("clean Sources drawer opens from both header pill and thread citation button with zero YouTube or ~MM:SS", async ({
    signedInPage: page,
  }) => {
    await unlockAll(page);
    await page.goto(`${lessonPath(WACC_LESSON)}?step=2`);
    await expectStep(page, WACC_LESSON, 2);

    // Asking a real question triggers lecture retrieval (kind="ask") so both header and thread source triggers appear.
    const askBox = page.getByRole("textbox", { name: PLAYER.ask });
    await askBox.fill("How do market value weights change WACC?");
    await page.getByRole("button", { name: PLAYER.send }).click();
    await expect(page.getByTestId("tutor-message")).toHaveCount(1);

    const headerPill = page.getByTestId("sources-trigger");
    const threadTrigger = page.getByTestId("turn-source-trigger");
    await expect(headerPill).toBeVisible();
    await expect(threadTrigger).toBeVisible();

    // Open via VisualPane header pill.
    await headerPill.click();
    const drawer = page.locator("#evidence-drawer");
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveAttribute("role", "dialog");
    await expect(drawer).toHaveAttribute("aria-modal", "true");
    await expect(drawer.getByRole("heading", { name: "Lesson Sources" })).toBeVisible();
    await expect(drawer.locator("li").first()).toBeVisible();

    const drawerTextFromHeader = (await drawer.innerText()) || "";
    expect(drawerTextFromHeader, "zero ~MM:SS timestamps in Sources drawer").not.toMatch(
      TIMESTAMP_RE,
    );
    expect(drawerTextFromHeader, "zero YouTube references in Sources drawer").not.toMatch(
      YOUTUBE_RE,
    );
    await expect(drawer.locator("iframe")).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(0);

    // Close via Escape.
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();

    // Open via thread citation button.
    await threadTrigger.click();
    await expect(drawer).toBeVisible();
    await expect(drawer.locator("li").first()).toBeVisible();
    const drawerTextFromThread = (await drawer.innerText()) || "";
    expect(drawerTextFromThread, "zero ~MM:SS timestamps in scoped Sources drawer").not.toMatch(
      TIMESTAMP_RE,
    );
    expect(drawerTextFromThread, "zero YouTube references in scoped Sources drawer").not.toMatch(
      YOUTUBE_RE,
    );

    // Close via Close button.
    await drawer.getByRole("button", { name: "Close sources" }).click();
    await expect(drawer).toBeHidden();

    // Verify lesson words and Notebook references carry zero YouTube or timestamp leaks.
    const pageText = await lessonWords(page).innerText();
    expect(pageText).not.toMatch(YOUTUBE_RE);
    expect(pageText).not.toMatch(TIMESTAMP_RE);
    expect(NOTEBOOK.title).toBe("Notebook");
  });
});
