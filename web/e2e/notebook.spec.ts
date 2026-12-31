/**
 * Unified Notebook Hub, Formula Vault & Worth Another Look E2E suite (SPEC-v4 §§7, 8, 9, 12.2).
 *
 * Proves offline (RAGBOT_OFFLINE=1):
 * 1. Single-hop 308 redirects: /progress -> /notebook?tab=review, /map -> /notebook (signed in & out).
 * 2. Strictly 3-item top navigation ("Lessons", "Notebook", "Value") on signed-in pages including
 *    /notebook (all tabs) and /history.
 * 3. Full Saved Widgets lifecycle: Save from Lesson Room -> open /notebook?tab=widgets ->
 *    focused detail (strictly ONE <SceneView bare={true} />, zero redundant metrics strip) ->
 *    tweak slider/title/note & Save changes -> Save as copy -> Remove (2-step inline).
 * 4. Formula Vault (/notebook?tab=formulas): completing 4_13 Step 2 auto-adds WACC -> open
 *    "Remember the formula" -> complete tap-only Cloze & Parsons (flex-wrap + >=44px tiles +
 *    aria-pressed + polite live region) + "Show me the formula" escape hatch.
 * 5. Worth Another Look (/notebook?tab=review): single-column RefreshList + <details> disclosures
 *    ("What you can do now", etc.), zero KPI walls, zero progress bars, zero tab badges,
 *    zero jargon, clean axe & reflow across 320×568, 390×844, and 1280×800.
 */
import { NOTEBOOK } from "@/copy/notebook";
import { NAV } from "@/copy/glass/strings";

import {
  answerStep,
  assertNoHorizontalOverflow,
  expect,
  expectStep,
  firstLessonIds,
  goOn,
  lessonPath,
  resetLearner,
  test,
  unlockAll,
  URLS,
  VIEWPORTS,
  type Page,
} from "./fixtures";
import { expectAxeClean } from "./helpers/axe";
import { expectNoJargon, expectQuietHeader } from "./helpers/chrome";

const WACC_LESSON = "session.4_13_hurdle_rates_weights_and_wacc";

async function expectThreeItemNav(page: Page, label: string): Promise<void> {
  const navLinks = page.getByRole("banner").getByRole("navigation").getByRole("link");
  await expect(navLinks, `${label}: strictly 3-item top nav`).toHaveText([
    NAV.lessons,
    NAV.notebook,
    "Value",
  ]);
}

test.describe("Unified Notebook Hub", () => {
  test.beforeEach(() => {
    resetLearner();
  });

  test("single-hop 308 redirects map /progress and /map cleanly into /notebook", async ({
    request,
  }) => {
    const cases: Array<{ base: string; from: string; to: string }> = [
      { base: URLS.signedIn, from: "/progress", to: "/notebook?tab=review" },
      { base: URLS.signedIn, from: "/progress/review", to: "/notebook?tab=review" },
      { base: URLS.signedIn, from: "/map", to: "/notebook" },
      { base: URLS.signedIn, from: "/map/track-2", to: "/notebook" },
      { base: URLS.web, from: "/progress", to: "/notebook?tab=review" },
      { base: URLS.web, from: "/map", to: "/notebook" },
    ];

    for (const c of cases) {
      const response = await request.get(`${c.base}${c.from}`, { maxRedirects: 0 });
      expect(response.status(), `${c.base}${c.from} status`).toBe(308);
      const location = response.headers()["location"] ?? "";
      const target = new URL(location, c.base);
      expect(`${target.pathname}${target.search}`, `${c.base}${c.from} Location`).toBe(c.to);
    }
  });

  test("strictly 3-item top nav (Lessons / Notebook / Value) holds on /learn, /notebook tabs, and /history", async ({
    signedInPage: page,
  }) => {
    for (const route of [
      "/learn",
      "/notebook",
      "/notebook?tab=formulas",
      "/notebook?tab=review",
      "/history",
    ]) {
      await page.goto(route);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectThreeItemNav(page, route);
      await expectQuietHeader(page, { signedIn: true, label: route });
    }
  });

  test("Saved Widgets full lifecycle: save from lesson -> open focused detail -> edit & save -> copy -> 2-step remove", async ({
    signedInPage: page,
  }) => {
    const [firstLessonId] = firstLessonIds(1);
    await page.goto(lessonPath(firstLessonId));
    await expectStep(page, firstLessonId, 1);

    // Progressive Save starts hidden on untouched Lesson Widget, appears after moving the slider.
    await expect(page.getByTestId("save-widget-button")).toHaveCount(0);
    const lessonSlider = page.getByRole("slider", { name: "Borrow from the bank" });
    await lessonSlider.fill("50000");
    await lessonSlider.blur();
    await expect(lessonSlider).toHaveValue("50000");

    const saveBtn = page.getByTestId("save-widget-button");
    await expect(saveBtn).toBeVisible();
    const saveResponse = page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname === "/api/bff/api/saved-widgets",
    );
    await saveBtn.click();
    expect((await saveResponse).status(), "save lesson widget").toBe(201);
    await expect(page.getByTestId("save-widget-confirmation")).toBeVisible();

    // Open Notebook Tab 1 (?tab=widgets) and verify the saved row appears.
    await page.goto("/notebook?tab=widgets");
    await expect(page.getByRole("heading", { level: 1, name: NOTEBOOK.title })).toBeVisible();
    const list = page.getByTestId("saved-widgets-list");
    await expect(list).toBeVisible();
    const rows = page.getByTestId("saved-widget-row");
    await expect(rows).toHaveCount(1);

    // Open focused detail: strictly ONE live <SceneView bare={true} />, zero .scene-task, zero metrics strip.
    await rows.first().getByRole("button", { name: NOTEBOOK.widgets.openWidget }).click();
    const detail = page.getByTestId("saved-widget-detail");
    await expect(detail).toBeVisible();
    await expect(detail.locator(".scene")).toHaveCount(1);
    await expect(detail.locator(".scene-task")).toHaveCount(0);
    await expect(detail.locator('[data-testid*="metrics"]')).toHaveCount(0);
    await expect(detail.getByRole("slider", { name: "Borrow from the bank" })).toHaveValue("50000");

    // Tweak slider, edit Title & Note, and Save changes.
    const detailSlider = detail.getByRole("slider", { name: "Borrow from the bank" });
    await detailSlider.fill("80000");
    await detailSlider.blur();
    await expect(detailSlider).toHaveValue("80000");

    const titleInput = detail.getByLabel(NOTEBOOK.widgets.titleLabel);
    const noteInput = detail.getByLabel(NOTEBOOK.widgets.noteLabel);
    await titleInput.fill("Clinic loan at $80k");
    await noteInput.fill("Higher debt raises total assets without changing my own equity.");

    const patchResponse = page.waitForResponse(
      (res) =>
        res.request().method() === "PATCH" &&
        new URL(res.url()).pathname.startsWith("/api/bff/api/saved-widgets/"),
    );
    await detail.getByRole("button", { name: NOTEBOOK.widgets.saveChanges }).click();
    expect((await patchResponse).status(), "PATCH saved widget").toBe(200);
    await expect(detail.getByText(NOTEBOOK.widgets.savedStatus)).toBeVisible();

    // Reload to verify persisted slider, title, and note.
    await page.reload();
    await expect(detail).toBeVisible();
    await expect(detail.getByRole("slider", { name: "Borrow from the bank" })).toHaveValue("80000");
    await expect(detail.getByLabel(NOTEBOOK.widgets.titleLabel)).toHaveValue("Clinic loan at $80k");
    await expect(detail.getByLabel(NOTEBOOK.widgets.noteLabel)).toHaveValue(
      "Higher debt raises total assets without changing my own equity.",
    );

    // Save as copy creates a second independent widget and opens it.
    const originalUrl = page.url();
    await detail.getByLabel(NOTEBOOK.widgets.titleLabel).fill("Clinic loan stress test");
    const copyResponse = page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname.endsWith("/copy"),
    );
    await detail.getByRole("button", { name: NOTEBOOK.widgets.saveAsCopy }).click();
    expect((await copyResponse).status(), "POST saved widget copy").toBe(201);
    await expect.poll(() => page.url()).not.toBe(originalUrl);
    await expect(detail.getByLabel(NOTEBOOK.widgets.titleLabel)).toHaveValue(
      "Clinic loan stress test",
    );

    // Go back to list: 2 saved widgets now exist (filter strip appears at >= 2).
    await detail.getByRole("button", { name: NOTEBOOK.widgets.backToAll }).click();
    await expect(page.getByTestId("saved-widget-row")).toHaveCount(2);
    await expect(page.getByTestId("saved-widgets-filters")).toBeVisible();

    // Open the copy and remove it via 2-step inline confirmation (no window.confirm).
    await page
      .getByTestId("saved-widget-row")
      .filter({ hasText: "Clinic loan stress test" })
      .getByRole("button", { name: NOTEBOOK.widgets.openWidget })
      .click();
    await expect(detail).toBeVisible();

    await detail.getByRole("button", { name: NOTEBOOK.widgets.remove, exact: true }).click();
    await expect(detail.getByText(NOTEBOOK.widgets.removePrompt)).toBeVisible();
    const deleteResponse = page.waitForResponse(
      (res) =>
        res.request().method() === "DELETE" &&
        new URL(res.url()).pathname.startsWith("/api/bff/api/saved-widgets/"),
    );
    await detail.getByRole("button", { name: NOTEBOOK.widgets.confirmRemove }).click();
    expect((await deleteResponse).status(), "DELETE saved widget").toBe(200);

    // Back to list with only the original widget remaining.
    await expect(page.getByTestId("saved-widget-row")).toHaveCount(1);
    await expect(page.getByTestId("saved-widget-row").first()).toContainText("Clinic loan at $80k");
  });

  test("Formula Vault: completing 4_13 Step 2 auto-adds WACC and supports tap-only Cloze, Parsons, and escape hatch", async ({
    signedInPage: page,
  }) => {
    await unlockAll(page);
    await page.goto(`${lessonPath(WACC_LESSON)}?step=2`);
    await expectStep(page, WACC_LESSON, 2);

    // Answer Step 2 and continue to Step 3 so PUT /progress auto-adds formula.wacc to the vault.
    await answerStep(page, WACC_LESSON, 2, "correct");
    const progressSave = page.waitForResponse(
      (res) =>
        res.request().method() === "PUT" &&
        new URL(res.url()).pathname ===
          `/api/bff/api/classroom/${encodeURIComponent(WACC_LESSON)}/progress`,
    );
    await goOn(page);
    await expectStep(page, WACC_LESSON, 3);
    expect((await progressSave).ok(), "PUT /progress saves Step 2 completion").toBe(true);

    // Open Formula Vault tab and verify WACC was automatically added.
    await page.goto("/notebook?tab=formulas");
    await expect(page.getByTestId("formula-vault-view")).toBeVisible();
    const waccCard = page
      .getByTestId("formula-vault-card")
      .filter({ hasText: /WACC|Cost of capital/i });
    await expect(waccCard).toHaveCount(1);

    // Open tap-only recall ("Remember the formula").
    await waccCard.getByRole("button", { name: NOTEBOOK.vault.rememberCta }).click();
    const recallCard = waccCard.getByTestId("formula-recall-card");
    await expect(recallCard).toBeVisible();

    // Stages 0 & 1: Cloze (tap "(1 − t)" twice to advance review_stage 0 -> 1 -> 2).
    for (let stage = 0; stage < 2; stage++) {
      await expect(recallCard).toHaveAttribute("data-stage", "cloze");
      await recallCard.getByRole("button", { name: "(1 − t)", exact: true }).click();
      const clozeResult = recallCard.getByTestId("formula-recall-result");
      await expect(clozeResult).toBeVisible();
      await expect(clozeResult).toContainText(NOTEBOOK.recall.feedbackHeadingPass);
      await recallCard.getByRole("button", { name: NOTEBOOK.recall.tryAnother }).click();
    }

    // Stage 2: Parsons (tap-only tile assembly, flex-wrap, >= 44px touch targets).
    await expect(recallCard).toHaveAttribute("data-stage", "parsons");

    const tileTray = recallCard.getByTestId("parsons-tile-tray");
    await expect(tileTray).toBeVisible();
    const flexWrap = await tileTray.evaluate((el) => getComputedStyle(el).flexWrap);
    expect(flexWrap, "Parsons tile tray wraps cleanly").toBe("wrap");

    const tileButtons = tileTray.getByRole("button");
    const tileCount = await tileButtons.count();
    expect(tileCount).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < tileCount; i++) {
      const box = await tileButtons.nth(i).boundingBox();
      expect(box?.height ?? 0, `Parsons tile ${i} height >= 44px`).toBeGreaterThanOrEqual(44);
    }

    // Tap the 3 correct tiles in order; verify aria-pressed and screen-reader status announcement.
    for (const label of ["Market E/(D+E)", "Market D/(D+E)", "Kd × (1 − t)"]) {
      const tile = tileTray.getByRole("button", { name: label, exact: true });
      await tile.click();
      await expect(tile).toHaveAttribute("aria-pressed", "true");
    }
    await expect(recallCard.locator('p.sr-only[role="status"][aria-live="polite"]')).toContainText(
      /Placed .* in slot 3 of 3/,
    );

    await recallCard.getByRole("button", { name: NOTEBOOK.recall.checkFormula }).click();
    const parsonsResult = recallCard.getByTestId("formula-recall-result");
    await expect(parsonsResult).toBeVisible();
    await expect(parsonsResult).toContainText(NOTEBOOK.recall.feedbackHeadingPass);

    // Advance to next prompt and verify the "Show me the formula" escape hatch.
    await recallCard.getByRole("button", { name: NOTEBOOK.recall.tryAnother }).click();
    const revealButton = recallCard.getByRole("button", { name: NOTEBOOK.recall.showFormula });
    await expect(revealButton).toBeVisible();
    await revealButton.click();

    const revealResult = recallCard.getByTestId("formula-recall-result");
    await expect(revealResult).toBeVisible();
    await expect(revealResult).toContainText("WACC");
    await expectNoJargon(page, "/notebook?tab=formulas recall");
  });

  test("Worth Another Look has single-column RefreshList, calm <details> disclosures, zero KPI walls/badges/jargon, and clean axe + reflow", async ({
    signedInPage: page,
  }) => {
    await page.goto("/notebook?tab=review");
    await expect(page.getByRole("heading", { level: 1, name: NOTEBOOK.title })).toBeVisible();
    await expect(page.getByTestId("worth-another-look-tab")).toBeVisible();
    await expect(page.getByTestId("progress-refresh")).toBeVisible();

    // Calm <details> disclosure for "What you can do now" (no KPI wall or progress bar).
    const whatYouCanDo = page.getByTestId("disclosure-what-you-can-do");
    await expect(whatYouCanDo).toBeVisible();
    await expect(whatYouCanDo.locator("summary")).toContainText(
      NOTEBOOK.review.whatYouCanDoHeading,
    );

    // Anti-requirements: zero KPI hero cards, zero progress bars, zero numeric tab badges.
    await expect(page.getByTestId("progress-hero")).toHaveCount(0);
    await expect(page.locator('[role="progressbar"]')).toHaveCount(0);

    const tabs = page.getByRole("tablist", { name: NOTEBOOK.tabsLabel }).getByRole("tab");
    await expect(tabs).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      const text = (await tabs.nth(i).innerText()).trim();
      expect(text, `tab ${i} must have zero numeric count badges`).not.toMatch(/\d/);
    }

    await expectNoJargon(page, "/notebook?tab=review");
    await expectAxeClean(page, "/notebook?tab=review desktop");

    // Reflow & axe across 1280×800, 390×844, and 320×568.
    for (const [label, viewport] of [
      ["1280x800", { width: 1280, height: 800 }],
      ["390x844", VIEWPORTS.mobile],
      ["320x568", { width: 320, height: 568 }],
    ] as const) {
      await page.setViewportSize(viewport);
      await assertNoHorizontalOverflow(page, `/notebook?tab=review ${label}`);
    }
    await expectAxeClean(page, "/notebook?tab=review 320x568");
  });
});
