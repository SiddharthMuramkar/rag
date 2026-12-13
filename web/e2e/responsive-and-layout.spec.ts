import type { Page } from "@playwright/test";
import {
  assertNoOverlap,
  assertSingleRowChrome,
  assertViewportFit,
  cta,
  expect,
  journeyReady,
  LESSON_1,
  LESSON_1_URL,
  lessonWorkspaceReady,
  resetOfflineLearner,
  seen,
  settled,
  shown,
  switchTheme,
  test,
  thread,
  VIEWPORTS,
} from "./fixtures";

// Responsive, Layout, KaTeX & Route Redirect Regression Suite:
// - Verifies Desktop (1440x900), Tablet (768x1024), and Mobile (390x844) in BOTH Light and Dark
//   themes across /, /curriculum, /how-it-works, /login, /learn, and /learn/accounting?lesson=...
// - Enforces single-row 52px chrome, assertViewportFit (zero horizontal overflow, zero header
//   clipping/wrapping, zero KaTeX right-edge clipping on FormulaBreakdownCard), and zero overlap
//   between conversational [data-cta], [data-testid="still-confused-btn"], floating Sources pill,
//   and floating Composer across all 3 viewports.
// - Verifies /widgets returns HTTP 308 Permanent Redirect -> /how-it-works and renders cleanly.
// - Verifies /curriculum plain-English filters/search/topic preview with zero /widgets links.
// - Verifies mobile marketing drawer Appearance Light/Dark switcher and mobile lesson Tutor/Visual tabs.

const PUBLIC_AND_JOURNEY_ROUTES = [
  { path: "/", name: "Home" },
  { path: "/curriculum", name: "Curriculum" },
  { path: "/how-it-works", name: "How It Works" },
  { path: "/login", name: "Login" },
  { path: "/learn", name: "Course Journey" },
] as const;

async function scrollConversationToBottom(page: Page) {
  await thread(page).evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
}

async function assertTutorActionRowNoOverlap(
  page: Page,
  label: string,
  includeSourcesPill: boolean,
) {
  await scrollConversationToBottom(page);

  const primaryCta = cta(page);
  const confusedBtn = shown(page, "still-confused-btn");
  const composer = page.getByRole("form", { name: "Ask a question" });

  await expect(primaryCta, `Expected visible [data-cta] (${label})`).toBeVisible();
  await expect(confusedBtn, `Expected visible still-confused-btn (${label})`).toBeVisible();
  await expect(composer, `Expected visible Composer (${label})`).toBeVisible();

  const ctaBox = await primaryCta.boundingBox();
  const confusedBox = await confusedBtn.boundingBox();
  const composerBox = await composer.boundingBox();

  assertNoOverlap(ctaBox, confusedBox, `[data-cta] vs still-confused-btn (${label})`);
  assertNoOverlap(ctaBox, composerBox, `[data-cta] vs Composer (${label})`);
  assertNoOverlap(confusedBox, composerBox, `still-confused-btn vs Composer (${label})`);

  if (includeSourcesPill) {
    const sourcesPill = shown(page, "sources-trigger");
    await expect(sourcesPill, `Expected visible Sources pill (${label})`).toBeVisible();
    const sourcesBox = await sourcesPill.boundingBox();
    assertNoOverlap(ctaBox, sourcesBox, `[data-cta] vs Sources pill (${label})`);
    assertNoOverlap(confusedBox, sourcesBox, `still-confused-btn vs Sources pill (${label})`);
    assertNoOverlap(composerBox, sourcesBox, `Composer vs Sources pill (${label})`);
  }
}

test.describe("Responsive matrix, theme parity, /widgets 308 redirect & KaTeX fit", () => {
  test.beforeAll(async ({ request }) => {
    await resetOfflineLearner(request);
  });

  test("/widgets permanently redirects (308) to /how-it-works and renders the rewritten page", async ({
    page,
    request,
  }) => {
    const res = await request.get("/widgets", { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(res.headers()["location"] ?? "").toMatch(/\/how-it-works$/);

    await page.goto("/widgets");
    await expect(page).toHaveURL(/\/how-it-works$/);
    await expect(page).toHaveTitle(/How It Works.*Diversified/);
    await expect(page).not.toHaveTitle(/Diversified.*Diversified/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      /A calmer way to.*truly learn finance/i,
    );

    const overview = page.getByRole("region", { name: "How It Works overview" });
    await expect(overview.getByText("Courses", { exact: true })).toBeVisible();
    await expect(overview.getByText("7", { exact: true })).toBeVisible();
    await expect(overview.getByText("Guided Lessons", { exact: true })).toBeVisible();
    await expect(overview.getByText("47", { exact: true })).toBeVisible();
    await expect(overview.getByText("Exam Questions", { exact: true })).toBeVisible();
    await expect(overview.getByText("559", { exact: true })).toBeVisible();
    await expect(overview.getByText("Course Grounding", { exact: true })).toBeVisible();
    await expect(overview.getByText("100%", { exact: true })).toBeVisible();
    await assertViewportFit(page, { label: "/how-it-works (from /widgets redirect)" });
  });

  test("primary navigation, clean <title> tags, theme persistence, and /curriculum filtering", async ({
    page,
  }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.goto("/");
    await expect(page).not.toHaveTitle(/Diversified.*Diversified/);

    const primaryNav = page.getByRole("navigation", { name: "Primary" });
    await expect(primaryNav.getByRole("link")).toHaveCount(2);
    await expect(primaryNav.getByRole("link", { name: "Widgets" })).toHaveCount(0);

    // Navigate to Curriculum
    await primaryNav.getByRole("link", { name: "Curriculum" }).click();
    await expect(page).toHaveURL(/\/curriculum$/);
    await expect(primaryNav.getByRole("link", { name: "Curriculum" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page).toHaveTitle(/Curriculum.*Diversified/);
    await expect(page).not.toHaveTitle(/Diversified.*Diversified/);

    // Verify plain-English /curriculum filtering & topic expansion (zero /widgets links).
    await expect(page.locator('a[href="/widgets"], a[href^="/widgets?"]')).toHaveCount(0);
    await expect(page.getByText("Showing 47 of 47 lessons across 7 courses")).toBeVisible();

    const trackGroup = page.getByRole("group", { name: "Filter by curriculum track" });
    await trackGroup.getByRole("button", { name: "Foundations" }).click();
    await expect(page.getByText("Showing 20 of 47 lessons across 3 courses")).toBeVisible();

    await trackGroup.getByRole("button", { name: "All 7 Courses" }).click();
    await expect(page.getByText("Showing 47 of 47 lessons across 7 courses")).toBeVisible();

    const search = page.getByLabel("Search courses and lesson topics");
    await search.fill("Cash flow");
    await expect(page.getByText(/Showing \d+ of 47 lessons/)).toBeVisible();
    await page.getByRole("button", { name: /Clear filters/i }).click();
    await expect(page.getByText("Showing 47 of 47 lessons across 7 courses")).toBeVisible();

    const firstLesson = page.getByTestId(`syllabus-lesson-${LESSON_1}`);
    await firstLesson.getByRole("button", { name: /Preview \d+ topics/i }).click();
    await expect(firstLesson.getByText("Why Accountants Are Historians")).toBeVisible();
    await expect(firstLesson.getByText("Visual Guide").first()).toBeVisible();

    // Navigate to How It Works
    await primaryNav.getByRole("link", { name: "How It Works" }).click();
    await expect(page).toHaveURL(/\/how-it-works$/);
    await expect(primaryNav.getByRole("link", { name: "How It Works" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    // Theme toggles cleanly and persists across routes.
    await switchTheme(page, "dark");
    await primaryNav.getByRole("link", { name: "Curriculum" }).click();
    await expect(page).toHaveURL(/\/curriculum$/);
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await switchTheme(page, "light");
  });

  test("Mobile (390x844) signed-out navigation drawer has Appearance Light/Dark switcher on marketing pages", async ({
    page,
  }) => {
    await page.setViewportSize(VIEWPORTS.mobile);
    for (const path of ["/", "/curriculum", "/how-it-works"] as const) {
      await page.goto(path);
      const menuBtn = page.getByRole("button", { name: "Open navigation menu" });
      await expect(menuBtn).toBeVisible();
      await menuBtn.click();

      const dialog = page.getByRole("dialog", { name: "Mobile navigation" });
      await expect(dialog).toBeVisible();
      const appearance = dialog.getByRole("group", { name: "Appearance" });
      await expect(appearance).toBeVisible();

      const lightBtn = appearance.getByRole("button", { name: "Light" });
      const darkBtn = appearance.getByRole("button", { name: "Dark" });
      await darkBtn.click();
      await expect(darkBtn).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("html")).toHaveClass(/\bdark\b/);

      await lightBtn.click();
      await expect(lightBtn).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);

      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
  });

  for (const [viewportName, viewport] of Object.entries(VIEWPORTS) as Array<
    [keyof typeof VIEWPORTS, (typeof VIEWPORTS)[keyof typeof VIEWPORTS]]
  >) {
    test(`${viewportName} (${viewport.width}x${viewport.height}) fits all public & journey routes in Light and Dark themes`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);

      for (const route of PUBLIC_AND_JOURNEY_ROUTES) {
        await page.goto(route.path);
        if (route.path === "/learn") {
          await journeyReady(page);
        }
        await expect(page).not.toHaveTitle(/Diversified.*Diversified/);

        await switchTheme(page, "light");
        await assertViewportFit(page, {
          label: `${route.name} (${viewportName} light)`,
        });

        await switchTheme(page, "dark");
        await assertViewportFit(page, {
          label: `${route.name} (${viewportName} dark)`,
        });
      }
      await switchTheme(page, "light");
    });
  }

  test("Lesson workspace, single-row chrome, zero action-row overlap & KaTeX fit Desktop, Tablet, and Mobile in Light and Dark themes", async ({
    page,
    request,
  }) => {
    await resetOfflineLearner(request);
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.goto(LESSON_1_URL);
    await lessonWorkspaceReady(page);
    await assertSingleRowChrome(page, "Lesson 1 desktop");
    await settled(page);

    // Step through adaptive visuals twice to reach FormulaBreakdownCard with real KaTeX formulas.
    await shown(page, "still-confused-btn").click();
    await expect(seen(page, '[data-widget="ConceptBreakdownMap"]')).toBeVisible();
    await settled(page);
    await shown(page, "still-confused-btn").click();
    await expect(seen(page, '[data-widget="FormulaBreakdownCard"]')).toBeVisible();
    await settled(page);
    await expect(seen(page, "[data-latex]").first()).toBeVisible();

    for (const [viewportName, viewport] of Object.entries(VIEWPORTS) as Array<
      [keyof typeof VIEWPORTS, (typeof VIEWPORTS)[keyof typeof VIEWPORTS]]
    >) {
      await page.setViewportSize(viewport);

      for (const theme of ["light", "dark"] as const) {
        await switchTheme(page, theme);
        await assertSingleRowChrome(page, `Lesson 1 (${viewportName} ${theme})`);

        if (viewportName === "desktop") {
          await assertViewportFit(page, {
            label: `Lesson 1 FormulaBreakdownCard (${viewportName} ${theme})`,
          });
          await assertTutorActionRowNoOverlap(
            page,
            `Lesson 1 (${viewportName} ${theme})`,
            true,
          );
        } else {
          // On Tablet (768px) and Mobile (390px) (< lg 1024px), check BOTH Tutor and Visual tabs.
          const paneTabs = page.getByRole("tablist", { name: "Workspace panes" });
          await expect(paneTabs).toBeVisible();

          await paneTabs.getByRole("tab", { name: "Tutor" }).click();
          await assertViewportFit(page, {
            label: `Lesson 1 Tutor tab (${viewportName} ${theme})`,
          });
          await assertTutorActionRowNoOverlap(
            page,
            `Lesson 1 Tutor tab (${viewportName} ${theme})`,
            false,
          );

          await paneTabs.getByRole("tab", { name: "Visual" }).click();
          await expect(seen(page, '[data-widget="FormulaBreakdownCard"]')).toBeVisible();
          await expect(seen(page, "[data-latex]").first()).toBeVisible();
          await assertViewportFit(page, {
            label: `Lesson 1 Visual tab + KaTeX (${viewportName} ${theme})`,
          });

          const sourcesPill = shown(page, "sources-trigger");
          await expect(sourcesPill).toBeVisible();
          const sourcesBox = await sourcesPill.boundingBox();
          expect(sourcesBox).not.toBeNull();
          expect(sourcesBox!.x).toBeGreaterThanOrEqual(-1);
          expect(sourcesBox!.x + sourcesBox!.width).toBeLessThanOrEqual(viewport.width + 1);
          expect(sourcesBox!.y + sourcesBox!.height).toBeLessThanOrEqual(viewport.height + 2);
        }
      }
    }
    await switchTheme(page, "light");
  });

  test("Mobile (390x844) lesson view switches between Tutor and Visual tabs with usable floating glass composer", async ({
    page,
    request,
  }) => {
    await resetOfflineLearner(request);
    await page.setViewportSize(VIEWPORTS.mobile);
    await page.goto(LESSON_1_URL);
    await lessonWorkspaceReady(page);
    await assertSingleRowChrome(page, "Lesson 1 mobile");
    await settled(page);

    const paneTabs = page.getByRole("tablist", { name: "Workspace panes" });
    const tutorTab = paneTabs.getByRole("tab", { name: "Tutor" });
    const visualTab = paneTabs.getByRole("tab", { name: "Visual" });

    await expect(tutorTab).toHaveAttribute("aria-selected", "true");
    await expect(visualTab).toHaveAttribute("aria-selected", "false");

    // Floating Liquid Glass composer stays visible, usable, and clear of post-reply actions.
    const composer = page.getByRole("form", { name: "Ask a question" });
    await expect(composer).toBeVisible();
    await expect(composer).toHaveClass(/\blg-glass\b/);
    const composerBox = await composer.boundingBox();
    expect(composerBox).not.toBeNull();
    expect(composerBox!.y + composerBox!.height).toBeLessThanOrEqual(VIEWPORTS.mobile.height + 2);
    await assertTutorActionRowNoOverlap(page, "Mobile initial Tutor tab", false);

    await composer.getByRole("textbox").fill("What is a balance sheet?");
    await composer.getByRole("button", { name: "Send" }).click();
    await expect(
      thread(page).getByRole("heading", { name: "What is a balance sheet?" }),
    ).toBeVisible();
    await settled(page);
    await assertTutorActionRowNoOverlap(page, "Mobile after composer reply", false);

    // Switch to Visual tab and verify visual + quiet Sources button work cleanly.
    await visualTab.click();
    await expect(visualTab).toHaveAttribute("aria-selected", "true");
    await expect(seen(page, '[data-widget="PredictCheckCard"]')).toBeVisible();
    await assertViewportFit(page, { label: "Mobile lesson Visual tab" });

    await shown(page, "sources-trigger").click();
    await expect(page.locator("#evidence-drawer")).toBeVisible();
    await page.getByRole("button", { name: "Close sources" }).click();
    await expect(page.locator("#evidence-drawer")).toBeHidden();

    // Switch back to Tutor tab cleanly.
    await tutorTab.click();
    await expect(tutorTab).toHaveAttribute("aria-selected", "true");
    await expect(composer).toBeVisible();
  });

  test("Dark closing CTA buttons never overlap on hover/focus and stay within 320px viewport with zero horizontal overflow", async ({
    page,
  }) => {
    await page.goto("/");

    const closingBand = page.getByRole("region", { name: "Value and getting started" });
    const closingPill = closingBand.getByRole("link", {
      name: /Free to start · Sign in with Google/i,
    });
    const primary = closingBand.getByRole("link", { name: "Start Course 1: Accounting" });
    const secondary = closingBand.getByRole("link", { name: "Browse the full curriculum" });

    async function assertClosingButtonsClean(label: string, expectSideBySide: boolean) {
      // Wait for hover/focus-visible spring transition to settle.
      await page.waitForTimeout(350);
      const readRect = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height };
      };
      const primaryRect = await primary.evaluate(readRect);
      const primaryBefore = await primary.evaluate((el) => {
        const s = getComputedStyle(el, "::before");
        return { content: s.content, left: s.left };
      });
      const secondaryRect = await secondary.evaluate(readRect);
      const { viewportWidth, scrollWidth } = await page.evaluate(() => ({
        viewportWidth: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }));
      const metrics = {
        primary: primaryRect,
        secondary: secondaryRect,
        viewportWidth,
        scrollWidth,
      };

      expect(
        primaryBefore.content === "none" || primaryBefore.left === "0px",
        `${label}: primary CTA ::before bled left (${JSON.stringify(primaryBefore)})`,
      ).toBe(true);

      const sameRow =
        Math.abs(metrics.primary.top - metrics.secondary.top) <
        Math.min(metrics.primary.height, metrics.secondary.height) / 2;

      if (expectSideBySide) {
        expect(sameRow, `${label}: expected closing CTAs to sit side-by-side`).toBe(true);
      }

      if (sameRow) {
        expect(
          metrics.primary.right,
          `${label}: primary CTA (${metrics.primary.right}) overlapped secondary CTA (${metrics.secondary.left})`,
        ).toBeLessThanOrEqual(metrics.secondary.left + 1);
      } else {
        expect(
          metrics.primary.bottom,
          `${label}: stacked primary CTA (${metrics.primary.bottom}) overlapped secondary CTA (${metrics.secondary.top})`,
        ).toBeLessThanOrEqual(metrics.secondary.top + 1);
      }

      expect(metrics.primary.left, `${label}: primary clipped left`).toBeGreaterThanOrEqual(-0.5);
      expect(
        metrics.primary.right,
        `${label}: primary overflowed viewport (${metrics.primary.right} > ${metrics.viewportWidth})`,
      ).toBeLessThanOrEqual(metrics.viewportWidth + 0.5);
      expect(metrics.secondary.left, `${label}: secondary clipped left`).toBeGreaterThanOrEqual(
        -0.5,
      );
      expect(
        metrics.secondary.right,
        `${label}: secondary overflowed viewport (${metrics.secondary.right} > ${metrics.viewportWidth})`,
      ).toBeLessThanOrEqual(metrics.viewportWidth + 0.5);
      expect(
        metrics.scrollWidth,
        `${label}: page horizontal overflow (${metrics.scrollWidth} > ${metrics.viewportWidth})`,
      ).toBeLessThanOrEqual(metrics.viewportWidth + 1);
    }

    // Desktop (1440px): verify side-by-side primary/secondary hover & keyboard :focus-visible do not overlap
    await page.setViewportSize(VIEWPORTS.desktop);
    await primary.scrollIntoViewIfNeeded();
    await primary.hover();
    await assertClosingButtonsClean("Closing CTA desktop hover", true);

    await secondary.hover();
    await assertClosingButtonsClean("Closing CTA desktop secondary hover", true);

    await page.mouse.move(4, 4);
    await closingPill.focus();
    await page.keyboard.press("Tab");
    await expect(primary).toBeFocused();
    await assertClosingButtonsClean("Closing CTA desktop focus-visible", true);

    // Narrow mobile (320px): buttons stay within 320px viewport with zero horizontal page overflow
    await page.setViewportSize({ width: 320, height: 568 });
    await primary.scrollIntoViewIfNeeded();
    await page.mouse.move(4, 4);
    await assertClosingButtonsClean("Closing CTA 320px default", false);

    await primary.hover();
    await assertClosingButtonsClean("Closing CTA 320px hover", false);

    await secondary.hover();
    await assertClosingButtonsClean("Closing CTA 320px secondary hover", false);

    await page.mouse.move(4, 4);
    await closingPill.focus();
    await page.keyboard.press("Tab");
    await expect(primary).toBeFocused();
    await assertClosingButtonsClean("Closing CTA 320px focus-visible", false);
  });
});
