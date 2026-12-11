import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// Production-grade E2E suite covering the multi-page Diversified v2 marketing & interactive experience:
//   1. Multi-page navigation across /, /curriculum, /how-it-works, /widgets, /login, /learn with zero
//      console errors, page errors, or >=400 HTTP responses, clean non-duplicated <title>s, active route
//      aria-current="page", and dark/light theme persistence.
//   2. Home (/): Living Autopilot Hero Studio advances automatically on mount, hands immediate control
//      to the user upon interaction ("Your control"), respects prefers-reduced-motion, and toggles
//      ProductManifesto Grounded Teaching vs. Honest Refusal.
//   3. /curriculum: All 7 classes / 45 lessons / 169 steps, track & search filters, step drawers, and
//      launching a lesson into /learn.
//   4. /how-it-works: 5-stage SSE GoldenLoopWalkthrough, PrimitivesShowcase 3-way capability switcher
//      (On-Syllabus, Confusion-Breaker Swap, Honest Refusal), and ArchitectureStackSection.
//   5. /widgets: All 17 real production A2UI pure-SVG widgets mounted live with zero asset 404s or
//      duplicate React keys, 9 calculator presets, live mock tutor telemetry, and client-side graded
//      LessonAssessmentCard with Reset test.
//   6. Mobile (390x844): Zero horizontal overflow across every route + accessible mobile drawer focus
//      restoration and navigation.

const SCREENSHOT_DIR = process.env.CAPTURE_WALKTHROUGH_SCREENSHOTS ?? "";

interface PageDiagnostics {
  consoleErrors: string[];
  pageErrors: string[];
  badResponses: string[];
}

function attachDiagnostics(page: Page): PageDiagnostics {
  const diag: PageDiagnostics = {
    consoleErrors: [],
    pageErrors: [],
    badResponses: [],
  };

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      diag.consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    diag.pageErrors.push(err.message);
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      diag.badResponses.push(`${res.status()} ${res.url()}`);
    }
  });

  return diag;
}

function assertCleanDiagnostics(diag: PageDiagnostics) {
  expect(diag.consoleErrors, `Console errors:\n${diag.consoleErrors.join("\n")}`).toEqual([]);
  expect(diag.pageErrors, `Page errors:\n${diag.pageErrors.join("\n")}`).toEqual([]);
  expect(diag.badResponses, `HTTP >=400 responses:\n${diag.badResponses.join("\n")}`).toEqual([]);
}

async function assertNoHorizontalOverflow(page: Page, routeLabel: string) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    overflow.scrollWidth,
    `Horizontal overflow on ${routeLabel}: scrollWidth=${overflow.scrollWidth} > innerWidth=${overflow.innerWidth}`,
  ).toBeLessThanOrEqual(overflow.innerWidth + 1);
}

async function maybeShot(page: Page, filename: string, fullPage = false) {
  if (!SCREENSHOT_DIR) return;
  mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, filename),
    fullPage,
  });
}

test.describe("Diversified v2 multi-page marketing & live studio experience", () => {
  test("navigates across all dedicated pages with active routes, clean titles, theme persistence, and zero errors", async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: /Master finance/i })).toBeVisible();
    await expect(page).not.toHaveTitle(/Diversified.*Diversified/);
    await assertNoHorizontalOverflow(page, "/ (desktop)");

    const primaryNav = page.getByRole("navigation", { name: "Primary" });

    // Navigate to Curriculum
    await primaryNav.getByRole("link", { name: "Curriculum" }).click();
    await expect(page).toHaveURL(/\/curriculum$/);
    await expect(primaryNav.getByRole("link", { name: "Curriculum" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page).toHaveTitle(/Curriculum.*Diversified/);
    await expect(page).not.toHaveTitle(/Diversified.*Diversified/);
    await assertNoHorizontalOverflow(page, "/curriculum (desktop)");
    await maybeShot(page, "desktop-curriculum-light.png");

    // Navigate to How it works
    await primaryNav.getByRole("link", { name: "How it works" }).click();
    await expect(page).toHaveURL(/\/how-it-works$/);
    await expect(primaryNav.getByRole("link", { name: "How it works" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page).toHaveTitle(/How It Works.*Diversified/);
    await assertNoHorizontalOverflow(page, "/how-it-works (desktop)");
    await maybeShot(page, "desktop-how-it-works-light.png");

    // Navigate to Widgets
    await primaryNav.getByRole("link", { name: "Widgets" }).click();
    await expect(page).toHaveURL(/\/widgets$/);
    await expect(primaryNav.getByRole("link", { name: "Widgets" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page).toHaveTitle(/Widgets.*Diversified/);
    await assertNoHorizontalOverflow(page, "/widgets (desktop)");
    await maybeShot(page, "desktop-widgets-light.png");

    // Toggle Dark mode and confirm persistence across route transitions
    const themeToggle = page.getByRole("button", { name: "Dark mode" }).first();
    await themeToggle.click();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await maybeShot(page, "desktop-widgets-dark.png");

    await primaryNav.getByRole("link", { name: "Curriculum" }).click();
    await expect(page).toHaveURL(/\/curriculum$/);
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);

    // Check /login split-panel dark + light
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1, name: /Sign in/i })).toBeVisible();
    await expect(page).not.toHaveTitle(/Diversified.*Diversified/);
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await assertNoHorizontalOverflow(page, "/login (desktop dark)");
    await maybeShot(page, "desktop-login-dark.png");

    // Check /learn Studio 2.0 Journey Map
    await page.goto("/learn");
    await expect(page.getByRole("heading", { level: 1, name: "Your course journey" })).toBeVisible();
    await expect(page).not.toHaveTitle(/Diversified.*Diversified/);
    await assertNoHorizontalOverflow(page, "/learn (desktop dark)");
    await maybeShot(page, "desktop-learn-dark.png");

    // Return home in dark mode, capture, then restore light mode
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await maybeShot(page, "desktop-home-dark.png");

    const lightToggle = page.getByRole("button", { name: "Dark mode" }).first();
    await lightToggle.click();
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);

    assertCleanDiagnostics(diag);
  });

  test("Home autopilot hero animates automatically, hands instant control to user, respects reduced motion, and tests Honest Manifesto", async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);

    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");

    const heroPreview = page.getByRole("region", {
      name: "Interactive Diversified Studio preview",
    });
    await expect(heroPreview).toBeVisible();
    await heroPreview.scrollIntoViewIfNeeded();

    // Autopilot begins in Live demo mode and automatically moves Debt Weight + WACC without clicks
    await expect(heroPreview.getByTestId("autopilot-status-pill")).toHaveText(/Live demo/i);
    await expect(heroPreview.getByTestId("preview-wacc-value")).not.toHaveText("7.91%", {
      timeout: 6_000,
    });
    await maybeShot(page, "desktop-home-hero-live.png");

    // Instant human takeover when clicking Reset — autopilot immediately yields to "Your control"
    await heroPreview.getByRole("button", { name: "Reset" }).click();
    await expect(heroPreview.getByTestId("autopilot-status-pill")).toHaveText(/Your control/i);
    await expect(heroPreview.getByTestId("preview-wacc-value")).toHaveText("7.91%");

    // Verify autopilot stays yielded and does NOT overwrite user state
    await page.waitForTimeout(1_400);
    await expect(heroPreview.getByTestId("preview-wacc-value")).toHaveText("7.91%");

    // Switch to ACC-101 Confusion-Breaker and trigger "I don't understand"
    const previewTabs = heroPreview.getByRole("tablist", { name: "Preview lessons" });
    await previewTabs.getByRole("tab", { name: /Confusion-Breaker/i }).click();
    await heroPreview
      .getByRole("button", { name: /I don't understand — show simpler visual/i })
      .click();
    await expect(heroPreview.getByText("Adapted · Plain-English Analogy")).toBeVisible();
    await maybeShot(page, "desktop-home-confusion-breaker.png");

    // Switch to CLC-501 Corporate Life Cycle and verify all 6 canonical stages exist
    await previewTabs.getByRole("tab", { name: /Corporate Life Cycle/i }).click();
    await expect(heroPreview.getByText("Financing & Value Levers by Stage")).toBeVisible();
    for (const stage of [
      "Start-up",
      "Young Growth",
      "High Growth",
      "Mature Growth",
      "Mature Stable",
      "Decline",
    ]) {
      await expect(heroPreview.getByRole("button", { name: new RegExp(stage, "i") })).toBeVisible();
    }

    // Switch to CF-201 Mastery Quiz and grade answer
    await previewTabs.getByRole("tab", { name: /Mastery Quiz/i }).click();
    await heroPreview.getByRole("button", { name: /Market value of equity/i }).click();
    await expect(heroPreview.getByText(/Correct\./)).toBeVisible();

    // ProductManifesto: interactive Grounded Teaching vs. Honest Refusal guardrail toggle
    const refusalPrompt = page.getByRole("button", {
      name: /Should I buy NVDA call options before earnings/i,
    });
    await refusalPrompt.scrollIntoViewIfNeeded();
    await refusalPrompt.click();
    await expect(page.getByText("Honest Refusal · Out of Corpus")).toBeVisible();
    await maybeShot(page, "desktop-home-manifesto-light.png");

    // Verify prefers-reduced-motion keeps hero settled without unsolicited motion
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const settledHero = page.getByRole("region", {
      name: "Interactive Diversified Studio preview",
    });
    await expect(settledHero.getByTestId("preview-wacc-value")).toHaveText("7.91%");
    await page.waitForTimeout(1_800);
    await expect(settledHero.getByTestId("preview-wacc-value")).toHaveText("7.91%");

    assertCleanDiagnostics(diag);
  });

  test("/curriculum filters all 7 classes & 45 lessons, expands steps, and launches into /learn", async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);

    await page.goto("/curriculum");
    await expect(page.getByText("Showing 45 of 45 lessons across 7 classes")).toBeVisible();

    const trackGroup = page.getByRole("group", { name: "Filter by curriculum track" });
    await trackGroup.getByRole("button", { name: "Foundations" }).click();
    await expect(page.getByText("Showing 18 of 45 lessons across 3 classes")).toBeVisible();

    await trackGroup.getByRole("button", { name: "All 7 Classes" }).click();
    await expect(page.getByText("Showing 45 of 45 lessons across 7 classes")).toBeVisible();

    const search = page.getByLabel("Search lessons, topics, or widgets");
    await search.fill("WACC");
    await expect(page.getByText(/Showing \d+ of 45 lessons/)).toBeVisible();
    await expect(page.getByTestId("syllabus-course-corporate-finance")).toBeVisible();

    await page.getByRole("button", { name: /Clear filters/i }).click();
    await expect(page.getByText("Showing 45 of 45 lessons across 7 classes")).toBeVisible();

    // Expand Course 1 Lesson 1 steps and verify widget badges render
    const firstLesson = page.getByTestId("syllabus-lesson-acc-01-financial-statements-overview");
    await firstLesson.getByRole("button", { name: /Inspect \d+ steps/i }).click();
    await expect(firstLesson.getByText("Why Accounting Exists")).toBeVisible();

    // Launch into /learn/accounting
    await firstLesson.getByRole("link", { name: /Launch lesson/i }).click();
    await expect(page).toHaveURL(/\/learn\/accounting\?lesson=acc-01-financial-statements-overview/);

    assertCleanDiagnostics(diag);
  });

  test("/how-it-works exercises 5-stage SSE wire trace, 3-way capabilities switcher, and stack layers", async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);

    await page.goto("/how-it-works");

    // 5-stage Golden Loop walkthrough
    const walkthrough = page.getByRole("region", { name: "Golden learner loop walkthrough" });
    const stepTabs = walkthrough.getByRole("tablist", { name: "Lesson turn walkthrough steps" });
    await expect(walkthrough.getByRole("tabpanel")).toContainText("welcome_lesson");

    await stepTabs.getByRole("tab", { name: /04 · Confusion-Breaker Swap/i }).click();
    await expect(walkthrough.getByRole("tabpanel")).toContainText("still_confused");
    await expect(walkthrough.getByRole("tabpanel")).toContainText("ConceptBreakdownMap");

    // PrimitivesShowcase Stage 03 3-way capability switcher
    const primitives = page.getByRole("region", {
      name: "How Diversified's grounded RAG pipeline works",
    });
    await primitives.getByRole("button", { name: /Strict grounding/i }).click();

    const modeGroup = primitives.getByRole("group", { name: "Grounding mode comparison" });
    await modeGroup.getByRole("button", { name: /Confusion-Breaker Swap/i }).click();
    await expect(primitives.getByText(/AdaptiveConfusionCapability · Fired/i)).toBeVisible();

    await modeGroup.getByRole("button", { name: /Off-Syllabus Honest Refusal/i }).click();
    await expect(primitives.getByText(/Honest Refusal · Out of Corpus/i)).toBeVisible();

    // Architecture stack verifies real PedagogyHooksCapability and corpus metrics
    await expect(page.getByText(/10,503/).first()).toBeVisible();
    await expect(page.getByText(/PedagogyHooksCapability/).first()).toBeVisible();

    assertCleanDiagnostics(diag);
  });

  test("/widgets mounts all 17 live A2UI widgets, streams mock tutor telemetry, and grades Mastery Test client-side", async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);

    await page.goto("/widgets");

    const gallery = page.getByTestId("widget-gallery");
    const workbench = page.getByTestId("widget-workbench");
    const telemetry = page.getByTestId("mock-tutor-telemetry");

    // All 17 real production widgets mounted simultaneously with zero 404 asset loads
    await expect(gallery.locator('[data-testid^="widget-card-"]')).toHaveCount(17);

    // Workbench: switch calculator preset, adjust slider, and share with mock tutor
    await workbench.getByTestId("preset-tab-capm_beta").click();
    await expect(workbench.getByTestId("preset-tab-capm_beta")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await workbench.getByTestId("preset-tab-wacc").click();
    await workbench.getByRole("slider", { name: "Debt Weight (D / V)" }).fill("40");
    await workbench.getByRole("button", { name: /Share with Tutor/i }).click();
    await expect(telemetry).toContainText("report_widget_interaction");
    await expect(telemetry.getByTestId("mock-tutor-reaction")).toContainText(
      /deterministic engine recomputed/i,
    );

    // DistributionChart Share with Tutor must emit ZERO duplicate-key React console errors
    const distCard = gallery.getByTestId("widget-card-DistributionChart");
    await distCard.scrollIntoViewIfNeeded();
    await distCard.getByRole("slider", { name: "Mean" }).fill("11.5");
    await distCard.getByRole("button", { name: /Share with Tutor/i }).click();
    await expect(telemetry).toContainText("report_widget_interaction");

    // Family tabs filter cleanly
    const familyTabs = gallery.getByRole("tablist", { name: "Filter widgets by family" });
    await familyTabs.getByRole("tab", { name: /Beginner Visuals/i }).click();
    await expect(gallery.locator('[data-testid^="widget-card-"]')).toHaveCount(3);
    await familyTabs.getByRole("tab", { name: /Study & Mastery/i }).click();
    await expect(gallery.locator('[data-testid^="widget-card-"]')).toHaveCount(3);

    // Live client-side Mastery Test grading inside Gallery + Reset test
    const assessmentCard = gallery.getByTestId("widget-card-LessonAssessmentCard");
    await assessmentCard
      .getByRole("radio", { name: /Market values reflect what it costs today/i })
      .click();
    await assessmentCard.getByRole("spinbutton", { name: /Answer to question 2/i }).fill("10");
    await assessmentCard
      .getByRole("radio", { name: /0% while operating losses shelter taxable income/i })
      .click();
    await assessmentCard.getByRole("button", { name: /Submit Lesson Test/i }).click();

    await expect(assessmentCard.getByText(/Mastery reached: 3 of 3 right \(100%\)/i)).toBeVisible();
    await expect(telemetry).toContainText("submit_lesson_assessment");
    await assessmentCard.getByRole("button", { name: /Reset test/i }).click();
    await expect(assessmentCard.getByRole("button", { name: /Submit Lesson Test/i })).toBeVisible();

    await familyTabs.getByRole("tab", { name: /All 17/i }).click();
    await expect(gallery.locator('[data-testid^="widget-card-"]')).toHaveCount(17);

    assertCleanDiagnostics(diag);
  });

  test("mobile 390x844 has zero horizontal overflow across all routes and traps/restores drawer focus", async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);

    await page.setViewportSize({ width: 390, height: 844 });

    for (const [route, shot] of [
      ["/", "mobile-home-light.png"],
      ["/curriculum", "mobile-curriculum-light.png"],
      ["/how-it-works", "mobile-how-it-works-light.png"],
      ["/widgets", "mobile-widgets-light.png"],
      ["/login", "mobile-login-light.png"],
    ] as const) {
      await page.goto(route);
      await assertNoHorizontalOverflow(page, `${route} (390x844)`);
      await maybeShot(page, shot);
    }

    // Mobile drawer: open -> Escape restores focus -> open -> navigate to /widgets
    await page.goto("/");
    const menuBtn = page.getByRole("button", { name: "Open navigation menu" });
    await menuBtn.click();
    const sheet = page.getByRole("dialog", { name: "Mobile navigation" });
    await expect(sheet).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(menuBtn).toBeFocused();

    await menuBtn.click();
    await sheet.getByRole("link", { name: "Widgets" }).click();
    await expect(page).toHaveURL(/\/widgets$/);
    await expect(sheet).toBeHidden();

    assertCleanDiagnostics(diag);
  });
});
