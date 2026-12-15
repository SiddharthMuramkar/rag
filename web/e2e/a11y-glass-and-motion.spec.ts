import type { Page } from "@playwright/test";
import {
  assertNoOverlap,
  assertSingleRowChrome,
  assertViewportFit,
  BACKEND_URL,
  closeLessonSteps,
  cta,
  expect,
  journeyReady,
  LESSON_1_URL,
  lessonStepsNav,
  lessonWorkspaceReady,
  openLessonSteps,
  resetOfflineLearner,
  seen,
  settled,
  shown,
  SIGNED_IN_URL,
  switchTheme,
  test,
  thread,
  VIEWPORTS,
} from "./fixtures";

// Accessibility, Liquid Glass Optical/Fallback Gates & Motion Discipline E2E Suite:
// 1. Keyboard-only navigation & focus restoration:
//    - Skip-to-content link -> #main-content on / and /learn.
//    - Mobile drawer (390x844) Tab/Shift+Tab focus trap + Escape restoration.
//    - SyllabusDrawer Escape -> restores focus to lesson-breadcrumb-trigger.
//    - LessonStepPopover Escape -> restores focus to lesson-step-trigger.
//    - SourcesSheet, Lesson options (•••), Signed-in Account menu, and ResizableSplitPane keyboard.
// 2. Positive default Liquid Glass verification (Light & Dark):
//    - Active backdropFilter contains BOTH blur( and saturate( (never none) + ::before specular rim
//      on .lg-glass-bar, .lg-glass-pill, .lg-glass-popover, .rex-glass-nav, .lg-glass-sheet, .lg-glass, .lg-btn-glass.
// 3. Light + Dark prefers-reduced-transparency: reduce across ALL 9 Liquid Glass primitives:
//    - backdropFilter === "none", ::before suppressed, opaque alpha >= 0.99, and
//      .lg-glass-segment-active background differs from .lg-glass-segment track (never #fff-on-#fff).
// 4. CDP prefers-contrast: more in Light & Dark modes:
//    - opaque fallback, crisp borders (borderTopWidth >= 1px), and distinct active segments.
// 5. Runtime WCAG AA (>= 4.5:1) contrast verification across key Liquid Glass controls in Light & Dark.
// 6. Reduced-motion enforcement (transitionDuration / animationDuration <= 0.001s, scrollBehavior === "auto",
//    Hero Story paused), mobile (390x844) touch-target ergonomics, and Hero auto-scroll hygiene.

interface GlassSurfaceSpec {
  label: string;
  selector: string;
  /** True when globals.css / rex-fusion.css defines a `::before` specular rim for this surface. */
  hasRim: boolean;
}

interface GlassSurfaceReport {
  label: string;
  selector: string;
  hasRim: boolean;
  found: boolean;
  backdropFilter: string;
  backgroundImage: string;
  backgroundColor: string;
  bgAlpha: number;
  borderTopWidth: number;
  beforeDisplay: string;
  beforeContent: string;
}

async function inspectGlassSurfaces(
  page: Page,
  specs: readonly GlassSurfaceSpec[],
): Promise<GlassSurfaceReport[]> {
  return page.evaluate((items) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const parseAlpha = (raw: string): number => {
      const trimmed = raw.trim();
      if (!trimmed || trimmed === "transparent" || trimmed === "none") return 0;
      const rgbMatch =
        /^rgba?\(\s*[-+\d.]+%?\s*[,\s]\s*[-+\d.]+%?\s*[,\s]\s*[-+\d.]+%?(?:\s*[,/]\s*([-+\d.]+)(%?))?\s*\)$/i.exec(
          trimmed,
        );
      if (rgbMatch) {
        if (rgbMatch[1] === undefined) return 1;
        const val = Number.parseFloat(rgbMatch[1]);
        return rgbMatch[2] === "%" ? val / 100 : val;
      }
      const colorFnMatch = /^color\([^/]+(?:\/\s*([-+\d.]+)(%?))?\s*\)$/i.exec(trimmed);
      if (colorFnMatch) {
        if (colorFnMatch[1] === undefined) return 1;
        const val = Number.parseFloat(colorFnMatch[1]);
        return colorFnMatch[2] === "%" ? val / 100 : val;
      }
      if (!ctx) return 0;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "rgba(0, 0, 0, 0)";
      ctx.fillStyle = trimmed;
      ctx.fillRect(0, 0, 1, 1);
      return ctx.getImageData(0, 0, 1, 1).data[3] / 255;
    };

    const isVisible = (el: HTMLElement) => {
      const s = window.getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
    };

    return items.map((item) => {
      const el = Array.from(document.querySelectorAll<HTMLElement>(item.selector)).find(isVisible);
      if (!el) {
        return {
          ...item,
          found: false,
          backdropFilter: "",
          backgroundImage: "",
          backgroundColor: "",
          bgAlpha: 0,
          borderTopWidth: 0,
          beforeDisplay: "",
          beforeContent: "",
        };
      }
      const style = window.getComputedStyle(el);
      const beforeStyle = window.getComputedStyle(el, "::before");
      const backdropFilter =
        style.backdropFilter ||
        style.getPropertyValue("-webkit-backdrop-filter") ||
        "none";
      return {
        ...item,
        found: true,
        backdropFilter,
        backgroundImage: style.backgroundImage,
        backgroundColor: style.backgroundColor,
        bgAlpha: parseAlpha(style.backgroundColor),
        borderTopWidth: Number.parseFloat(style.borderTopWidth) || 0,
        beforeDisplay: beforeStyle.display,
        beforeContent: beforeStyle.content,
      };
    });
  }, specs);
}

interface ContrastTarget {
  label: string;
  selector: string;
}

interface ContrastReport {
  label: string;
  selector: string;
  found: boolean;
  ratio: number;
  foreground: string;
  background: string;
}

/**
 * In-browser WCAG 2.1 luminance contrast measurement for translucent Liquid Glass controls.
 * Walks DOM ancestry from `html` down to the target element, Porter-Duff compositing solid fills
 * and gradient stops (evaluating the strictest/minimum contrast across any linear-gradient stops).
 */
async function measureGlassContrast(
  page: Page,
  targets: readonly ContrastTarget[],
): Promise<ContrastReport[]> {
  return page.evaluate((items) => {
    type Rgba = { r: number; g: number; b: number; a: number };

    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const parseCssColor = (raw: string): Rgba | null => {
      const trimmed = raw.trim();
      if (!trimmed || trimmed === "none" || trimmed === "transparent") {
        return { r: 0, g: 0, b: 0, a: 0 };
      }
      const rgbMatch =
        /^rgba?\(\s*([-+\d.]+)(%?)\s*[,\s]\s*([-+\d.]+)(%?)\s*[,\s]\s*([-+\d.]+)(%?)(?:\s*[,/]\s*([-+\d.]+)(%?))?\s*\)$/i.exec(
          trimmed,
        );
      if (rgbMatch) {
        const ch = (v: string, pct: string) =>
          pct === "%" ? (Number.parseFloat(v) / 100) * 255 : Number.parseFloat(v);
        const aRaw = rgbMatch[7];
        const a =
          aRaw === undefined
            ? 1
            : rgbMatch[8] === "%"
              ? Number.parseFloat(aRaw) / 100
              : Number.parseFloat(aRaw);
        return {
          r: ch(rgbMatch[1], rgbMatch[2]),
          g: ch(rgbMatch[3], rgbMatch[4]),
          b: ch(rgbMatch[5], rgbMatch[6]),
          a: Math.max(0, Math.min(1, a)),
        };
      }
      const srgbMatch =
        /^color\(\s*srgb\s+([-+\d.]+)\s+([-+\d.]+)\s+([-+\d.]+)(?:\s*\/\s*([-+\d.]+)(%?))?\s*\)$/i.exec(
          trimmed,
        );
      if (srgbMatch) {
        const aRaw = srgbMatch[4];
        const a =
          aRaw === undefined
            ? 1
            : srgbMatch[5] === "%"
              ? Number.parseFloat(aRaw) / 100
              : Number.parseFloat(aRaw);
        return {
          r: Number.parseFloat(srgbMatch[1]) * 255,
          g: Number.parseFloat(srgbMatch[2]) * 255,
          b: Number.parseFloat(srgbMatch[3]) * 255,
          a: Math.max(0, Math.min(1, a)),
        };
      }
      if (!ctx) return null;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "rgba(0, 0, 0, 0)";
      ctx.fillStyle = trimmed;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      return { r: data[0], g: data[1], b: data[2], a: data[3] / 255 };
    };

    const extractGradientColors = (bgImage: string): Rgba[] => {
      if (!bgImage || bgImage === "none" || !bgImage.includes("gradient(")) return [];
      const matches = bgImage.match(/(?:rgba?|hsla?|oklch|oklab|color)\([^()]+\)/gi);
      if (!matches) return [];
      return matches
        .map((token) => parseCssColor(token))
        .filter((c): c is Rgba => c !== null && c.a > 0);
    };

    const compositeOver = (fg: Rgba, bg: Rgba): Rgba => {
      const a = fg.a + bg.a * (1 - fg.a);
      if (a <= 0) return { r: 0, g: 0, b: 0, a: 0 };
      return {
        r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
        g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
        b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
        a,
      };
    };

    const averageRgba = (colors: Rgba[]): Rgba => ({
      r: colors.reduce((sum, c) => sum + c.r, 0) / colors.length,
      g: colors.reduce((sum, c) => sum + c.g, 0) / colors.length,
      b: colors.reduce((sum, c) => sum + c.b, 0) / colors.length,
      a: colors.reduce((sum, c) => sum + c.a, 0) / colors.length,
    });

    const channelLum = (v255: number): number => {
      const s = v255 / 255;
      return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };

    const luminance = (c: Rgba): number =>
      0.2126 * channelLum(c.r) + 0.7152 * channelLum(c.g) + 0.0722 * channelLum(c.b);

    const contrastRatio = (a: Rgba, b: Rgba): number => {
      const l1 = luminance(a);
      const l2 = luminance(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    const fmt = (c: Rgba) => `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`;

    const isVisible = (el: HTMLElement) => {
      const s = window.getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
    };

    const rootPaper =
      parseCssColor(window.getComputedStyle(document.documentElement).backgroundColor) ?? {
        r: 255,
        g: 255,
        b: 255,
        a: 1,
      };
    const opaqueBase: Rgba = rootPaper.a >= 0.99 ? rootPaper : { r: 255, g: 255, b: 255, a: 1 };

    return items.map((item) => {
      const el = Array.from(document.querySelectorAll<HTMLElement>(item.selector)).find(isVisible);
      if (!el) {
        return { ...item, found: false, ratio: 0, foreground: "", background: "" };
      }

      const chain: HTMLElement[] = [];
      let cursor: HTMLElement | null = el;
      while (cursor) {
        chain.unshift(cursor);
        cursor = cursor.parentElement;
      }

      let backdrop: Rgba = opaqueBase;
      let candidateBackgrounds: Rgba[] = [backdrop];

      for (let i = 0; i < chain.length; i += 1) {
        const node = chain[i];
        const style = window.getComputedStyle(node);
        const solid = parseCssColor(style.backgroundColor);
        const gradientStops = extractGradientColors(style.backgroundImage);

        if (solid && solid.a > 0) {
          candidateBackgrounds = candidateBackgrounds.map((bg) => compositeOver(solid, bg));
          backdrop = compositeOver(solid, backdrop);
        }
        if (gradientStops.length > 0) {
          candidateBackgrounds = gradientStops.map((stop) => compositeOver(stop, backdrop));
          backdrop = compositeOver(averageRgba(gradientStops), backdrop);
        }
      }

      const targetStyle = window.getComputedStyle(el);
      const rawFg = parseCssColor(targetStyle.color) ?? { r: 0, g: 0, b: 0, a: 1 };
      const opacity = Number.parseFloat(targetStyle.opacity);
      const fgWithOpacity: Rgba = {
        ...rawFg,
        a: rawFg.a * (Number.isFinite(opacity) ? opacity : 1),
      };

      let worstRatio = Number.POSITIVE_INFINITY;
      let worstBg = backdrop;
      for (const bg of candidateBackgrounds) {
        const effFg = compositeOver(fgWithOpacity, bg);
        const r = contrastRatio(effFg, bg);
        if (r < worstRatio) {
          worstRatio = r;
          worstBg = bg;
        }
      }

      return {
        ...item,
        found: true,
        ratio: Number(worstRatio.toFixed(2)),
        foreground: fmt(compositeOver(fgWithOpacity, worstBg)),
        background: fmt(worstBg),
      };
    });
  }, targets);
}

test.describe("Keyboard accessibility, Liquid Glass optical/fallback gates & Hero motion discipline", () => {
  test.beforeAll(async ({ request }) => {
    await resetOfflineLearner(request, BACKEND_URL);
  });

  test("skip-to-content link works on / and /learn, and mobile drawer traps Tab & restores focus on Escape", async ({
    page,
  }) => {
    // 1. Skip-to-content on /
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.goto("/");
    await page.keyboard.press("Tab");
    const skipHome = page.getByRole("link", { name: "Skip to content" });
    await expect(skipHome).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main-content")).toBeFocused();

    // 2. Skip-to-content on /learn
    await page.goto("/learn");
    await journeyReady(page);
    await page.keyboard.press("Tab");
    const skipLearn = page.getByRole("link", { name: "Skip to content" });
    await expect(skipLearn).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main-content")).toBeFocused();

    // 3. Mobile drawer focus trap & Escape focus restoration (390x844)
    await page.setViewportSize(VIEWPORTS.mobile);
    await page.goto("/");
    const menuBtn = page.getByRole("button", { name: "Open navigation menu" });
    await menuBtn.focus();
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("dialog", { name: "Mobile navigation" });
    await expect(dialog).toBeVisible();
    const firstFocusable = dialog.getByRole("link", { name: "Diversified home" });
    await expect(firstFocusable).toBeFocused();

    // Shift+Tab from first focusable wraps to the last focusable inside the dialog.
    await page.keyboard.press("Shift+Tab");
    const insideAfterShiftTab = await page.evaluate(() => {
      const sheet = document.getElementById("mobile-nav-sheet");
      return Boolean(sheet && document.activeElement && sheet.contains(document.activeElement));
    });
    expect(insideAfterShiftTab, "Shift+Tab must stay trapped inside mobile drawer").toBe(true);

    // Tab from the last focusable wraps back to the first focusable inside the drawer.
    await page.keyboard.press("Tab");
    await expect(firstFocusable).toBeFocused();

    // Escape closes drawer and restores focus to opener button.
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(menuBtn).toBeFocused();
  });

  test("lesson workspace keyboard flows & Escape focus restoration: SyllabusDrawer, LessonStepPopover, SourcesSheet, menus & ResizableSplitPane", async ({
    page,
    request,
  }) => {
    await resetOfflineLearner(request, BACKEND_URL);
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.goto(LESSON_1_URL);
    await lessonWorkspaceReady(page);
    await assertSingleRowChrome(page, "keyboard flows");
    await settled(page);

    // 1. SyllabusDrawer keyboard open, Escape close & focus restoration to lesson-breadcrumb-trigger
    const breadcrumb = shown(page, "lesson-breadcrumb-trigger");
    await breadcrumb.focus();
    await page.keyboard.press("Enter");
    const syllabus = page.getByRole("complementary", { name: "Course syllabus" });
    await expect(syllabus).toBeVisible();
    await expect(syllabus.getByRole("button", { name: "Close syllabus" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(syllabus).toBeHidden();
    await expect(breadcrumb).toBeFocused();

    // 2. LessonStepPopover keyboard open, step focus, Escape close & focus restoration to lesson-step-trigger
    const stepTrigger = shown(page, "lesson-step-trigger");
    await stepTrigger.focus();
    await page.keyboard.press("Enter");
    const stepsNav = lessonStepsNav(page);
    await expect(stepsNav).toBeVisible();
    await expect(stepsNav.getByRole("button", { name: /^Step 1: / })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(stepsNav).toHaveCount(0);
    await expect(stepTrigger).toHaveAttribute("aria-expanded", "false");
    await expect(stepTrigger).toBeFocused();

    // 3. SourcesSheet keyboard open, focus management & Escape focus restoration
    const sourcesTrigger = shown(page, "sources-trigger");
    await sourcesTrigger.focus();
    await page.keyboard.press("Enter");
    const sourcesDrawer = page.locator("#evidence-drawer");
    await expect(sourcesDrawer).toBeVisible();
    await expect(sourcesDrawer.getByRole("button", { name: "Close sources" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(sourcesDrawer).toBeHidden();
    await expect(sourcesTrigger).toBeFocused();

    // 4. Lesson options (•••) menu keyboard roving focus & Escape restoration
    const moreBtn = shown(page, "lesson-more-menu");
    await moreBtn.focus();
    await page.keyboard.press("ArrowDown");
    const moreMenu = page.getByRole("menu", { name: "Lesson options" });
    await expect(moreMenu).toBeVisible();

    const firstMoreItem = moreMenu.getByRole("menuitem", { name: /Ask anything/i });
    const lastMoreItem = moreMenu.getByRole("menuitemcheckbox", { name: /Unlock all lessons/i });
    await expect(firstMoreItem).toBeFocused();
    await page.keyboard.press("End");
    await expect(lastMoreItem).toBeFocused();
    await page.keyboard.press("Home");
    await expect(firstMoreItem).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(moreMenu).toBeHidden();
    await expect(moreBtn).toBeFocused();

    // 5. ResizableSplitPane keyboard resizing (ArrowRight, ArrowLeft, Home, End, Enter, dblclick)
    const separator = page.getByRole("separator", { name: "Resize tutor and visual panes" });
    await expect(separator).toBeVisible();
    await separator.focus();
    await expect(separator).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(separator).toHaveAttribute("aria-valuenow", "50");

    await page.keyboard.press("ArrowRight");
    await expect(separator).toHaveAttribute("aria-valuenow", "52");

    await page.keyboard.press("ArrowLeft");
    await expect(separator).toHaveAttribute("aria-valuenow", "50");

    await page.keyboard.press("Home");
    await expect(separator).toHaveAttribute("aria-valuenow", "25");

    await page.keyboard.press("End");
    await expect(separator).toHaveAttribute("aria-valuenow", "75");

    await separator.dblclick();
    await expect(separator).toHaveAttribute("aria-valuenow", "50");

    // 6. Signed-in Account menu popover keyboard roving focus & Escape restoration
    await page.goto(`${SIGNED_IN_URL}/learn`);
    await journeyReady(page);
    const avatarBtn = page.getByRole("button", { name: "Account menu" });
    await expect(avatarBtn).toBeVisible();
    await avatarBtn.focus();
    await page.keyboard.press("ArrowDown");
    const accountMenu = page.getByRole("menu", { name: "Account menu" });
    await expect(accountMenu).toBeVisible();
    await page.keyboard.press("End");
    await expect(accountMenu.getByRole("menuitem", { name: /Sign out/i })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(accountMenu).toBeHidden();
    await expect(avatarBtn).toBeFocused();
  });

  test("default Liquid Glass renders backdropFilter blur+saturate and ::before specular rim in Light and Dark modes", async ({
    page,
    request,
  }) => {
    await resetOfflineLearner(request, BACKEND_URL);
    await page.setViewportSize(VIEWPORTS.desktop);

    const assertPositiveGlass = (reports: GlassSurfaceReport[], contextLabel: string) => {
      for (const report of reports) {
        expect(report.found, `Missing glass surface "${report.label}" (${contextLabel})`).toBe(
          true,
        );
        expect(
          report.backdropFilter,
          `Expected active backdropFilter (not "none") on "${report.label}" (${contextLabel})`,
        ).not.toBe("none");
        expect(
          report.backdropFilter,
          `Expected blur() in backdropFilter on "${report.label}" (${contextLabel}): ${report.backdropFilter}`,
        ).toMatch(/blur\(/);
        expect(
          report.backdropFilter,
          `Expected saturate() in backdropFilter on "${report.label}" (${contextLabel}): ${report.backdropFilter}`,
        ).toMatch(/saturate\(/);
        if (report.hasRim) {
          expect(
            report.beforeDisplay,
            `Expected visible ::before specular rim on "${report.label}" (${contextLabel})`,
          ).not.toBe("none");
          expect(
            report.beforeContent,
            `Expected non-none ::before content on "${report.label}" (${contextLabel})`,
          ).not.toBe("none");
        }
      }
    };

    const assertThemeAnchor = async (theme: "light" | "dark", contextLabel: string) => {
      const expectedBg = theme === "dark" ? "rgb(5, 16, 28)" : "rgb(255, 255, 255)";
      const expectedThemeColor = theme === "dark" ? "#05101c" : "#ffffff";
      const snapshot = await page.evaluate(() => {
        const html = document.documentElement;
        const metas = Array.from(
          document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
        ).map((meta) => ({
          content: meta.getAttribute("content"),
          media: meta.getAttribute("media"),
        }));
        return {
          backgroundColor: window.getComputedStyle(html).backgroundColor,
          metas,
        };
      });
      expect(
        snapshot.backgroundColor,
        `Expected html backgroundColor ${expectedBg} (${contextLabel})`,
      ).toBe(expectedBg);
      expect(
        snapshot.metas.length,
        `Expected at least one meta[name="theme-color"] (${contextLabel})`,
      ).toBeGreaterThanOrEqual(1);
      for (const meta of snapshot.metas) {
        expect(
          meta.content,
          `Expected meta[name="theme-color"] content="${expectedThemeColor}" (${contextLabel})`,
        ).toBe(expectedThemeColor);
        expect(
          meta.media,
          `Expected meta[name="theme-color"] media attribute stripped (${contextLabel})`,
        ).toBeNull();
      }
    };

    // 1. Homepage (/): .rex-glass-nav + Hero Story .lg-glass
    await page.goto("/");
    for (const theme of ["light", "dark"] as const) {
      await switchTheme(page, theme);
      await assertThemeAnchor(theme, `/ ${theme}`);
      const reports = await inspectGlassSurfaces(page, [
        { label: "SiteHeader .rex-glass-nav", selector: "header.rex-glass-nav", hasRim: true },
        {
          label: "HeroStory .lg-glass",
          selector: '[aria-label="Interactive learning story preview"].lg-glass',
          hasRim: true,
        },
      ]);
      assertPositiveGlass(reports, `/ ${theme}`);
    }
    await switchTheme(page, "light");
    await assertThemeAnchor("light", "/ light reset");

    // 2. /login: .lg-glass-bar + SignInCard .lg-glass-sheet + Continue with Google .lg-btn-glass
    await page.goto("/login");
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    for (const theme of ["light", "dark"] as const) {
      await switchTheme(page, theme);
      await assertThemeAnchor(theme, `/login ${theme}`);
      const reports = await inspectGlassSurfaces(page, [
        { label: "Login header .lg-glass-bar", selector: "header.lg-glass-bar", hasRim: true },
        { label: "SignInCard .lg-glass-sheet", selector: "section.lg-glass-sheet", hasRim: true },
        { label: "Login CTA .lg-btn-glass", selector: "button.lg-btn-glass", hasRim: true },
      ]);
      assertPositiveGlass(reports, `/login ${theme}`);
    }
    await switchTheme(page, "light");
    await assertThemeAnchor("light", "/login light reset");

    // 3. Lesson Studio (/learn/accounting): .lg-glass-bar, .lg-glass-pill, .lg-glass, .lg-btn-glass, .lg-glass-popover
    await page.goto(LESSON_1_URL);
    await lessonWorkspaceReady(page);
    await settled(page);
    // Complete Step 1's active check so the primary Continue CTA is enabled (WCAG 1.4.3 exempts disabled controls).
    await seen(page, '[data-widget="PredictCheckCard"]')
      .getByRole("button", { name: /Record and organize past money moves fairly under steady rules/i })
      .click();
    await expect(cta(page)).toBeEnabled();
    await settled(page);

    for (const theme of ["light", "dark"] as const) {
      await switchTheme(page, theme);
      await assertThemeAnchor(theme, `Lesson 1 ${theme}`);
      await openLessonSteps(page);
      const reports = await inspectGlassSurfaces(page, [
        { label: "StudioHeader .lg-glass-bar", selector: "header.lg-glass-bar", hasRim: true },
        {
          label: "Breadcrumb .lg-glass-pill",
          selector: '[data-testid="lesson-breadcrumb-trigger"].lg-glass-pill',
          hasRim: true,
        },
        {
          label: "Step trigger .lg-glass-pill",
          selector: '[data-testid="lesson-step-trigger"].lg-glass-pill',
          hasRim: true,
        },
        {
          label: "LessonStepPopover .lg-glass-popover",
          selector: '[role="dialog"].lg-glass-popover',
          hasRim: true,
        },
        {
          label: "Composer .lg-glass",
          selector: 'form[aria-label="Ask a question"].lg-glass',
          hasRim: true,
        },
        {
          label: "Simpler visual .lg-btn-glass",
          selector: '[data-testid="still-confused-btn"].lg-btn-glass',
          hasRim: true,
        },
        {
          label: "Sources trigger .lg-glass-pill",
          selector: '[data-testid="sources-trigger"].lg-glass-pill',
          hasRim: true,
        },
      ]);
      assertPositiveGlass(reports, `Lesson 1 ${theme}`);
      await closeLessonSteps(page);
    }
    await switchTheme(page, "light");
    await assertThemeAnchor("light", "Lesson 1 light reset");
  });

  test("prefers-reduced-transparency: reduce switches all Liquid Glass primitives to opaque fallbacks in Light and Dark modes", async ({
    page,
    request,
  }) => {
    await resetOfflineLearner(request, BACKEND_URL);
    await page.setViewportSize(VIEWPORTS.desktop);

    const assertOpaqueFallbacks = (reports: GlassSurfaceReport[], contextLabel: string) => {
      for (const surface of reports) {
        expect(surface.found, `Missing glass element "${surface.label}" (${contextLabel})`).toBe(
          true,
        );
        expect(
          surface.backdropFilter,
          `Expected backdropFilter === "none" on "${surface.label}" (${contextLabel})`,
        ).toBe("none");
        expect(
          surface.backgroundImage,
          `Expected backgroundImage === "none" on "${surface.label}" (${contextLabel})`,
        ).toBe("none");
        expect(
          surface.bgAlpha,
          `Expected opaque background alpha >= 0.99 on "${surface.label}" (${contextLabel}), got ${surface.backgroundColor}`,
        ).toBeGreaterThanOrEqual(0.99);
        if (surface.hasRim) {
          expect(
            surface.beforeDisplay,
            `Expected ::before display === "none" on "${surface.label}" (${contextLabel})`,
          ).toBe("none");
        } else {
          expect(
            surface.beforeDisplay === "none" || surface.beforeContent === "none",
            `Expected no ::before rim on "${surface.label}" (${contextLabel})`,
          ).toBe(true);
        }
      }
    };

    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
      });

      // 1. Homepage (/) in Light & Dark modes (.rex-glass-nav, .lg-glass, .lg-glass-segment / active)
      await page.goto("/");
      for (const theme of ["light", "dark"] as const) {
        await switchTheme(page, theme);
        const homeReports = await inspectGlassSurfaces(page, [
          { label: "SiteHeader .rex-glass-nav", selector: "header.rex-glass-nav", hasRim: true },
          {
            label: "HeroStory .lg-glass",
            selector: '[aria-label="Interactive learning story preview"].lg-glass',
            hasRim: true,
          },
          {
            label: "HeroStory .lg-glass-segment",
            selector: '[aria-label="Preview chapters"].lg-glass-segment',
            hasRim: false,
          },
          {
            label: "HeroStory .lg-glass-segment-active",
            selector: '[aria-label="Preview chapters"] .lg-glass-segment-active',
            hasRim: false,
          },
        ]);
        assertOpaqueFallbacks(homeReports, `/ ${theme}`);
        const trackBg = homeReports[2]?.backgroundColor;
        const activeBg = homeReports[3]?.backgroundColor;
        expect(
          activeBg,
          `Expected distinct .lg-glass-segment-active vs .lg-glass-segment on / (${theme}): active=${activeBg}, track=${trackBg}`,
        ).not.toBe(trackBg);
      }
      await switchTheme(page, "light");

      // 2. /login in Light & Dark modes (.lg-glass-bar, .lg-glass-sheet, .lg-btn-glass)
      await page.goto("/login");
      await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
      for (const theme of ["light", "dark"] as const) {
        await switchTheme(page, theme);
        const loginReports = await inspectGlassSurfaces(page, [
          { label: "Login header .lg-glass-bar", selector: "header.lg-glass-bar", hasRim: true },
          { label: "SignInCard .lg-glass-sheet", selector: "section.lg-glass-sheet", hasRim: true },
          { label: "Login CTA .lg-btn-glass", selector: "button.lg-btn-glass", hasRim: true },
        ]);
        assertOpaqueFallbacks(loginReports, `/login ${theme}`);
      }
      await switchTheme(page, "light");

      // 3. Lesson Studio (/learn/accounting) in BOTH Light & Dark modes across all glass primitives
      await page.goto(LESSON_1_URL);
      await lessonWorkspaceReady(page);
      await settled(page);

      for (const theme of ["light", "dark"] as const) {
        await switchTheme(page, theme);

        // Open LessonStepPopover -> verify bar, pills, composer, popover & glass button
        await openLessonSteps(page);
        const studioReports = await inspectGlassSurfaces(page, [
          { label: "StudioHeader .lg-glass-bar", selector: "header.lg-glass-bar", hasRim: true },
          {
            label: "Breadcrumb .lg-glass-pill",
            selector: '[data-testid="lesson-breadcrumb-trigger"].lg-glass-pill',
            hasRim: true,
          },
          {
            label: "Step trigger .lg-glass-pill",
            selector: '[data-testid="lesson-step-trigger"].lg-glass-pill',
            hasRim: true,
          },
          {
            label: "LessonStepPopover .lg-glass-popover",
            selector: '[role="dialog"].lg-glass-popover',
            hasRim: true,
          },
          {
            label: "Composer .lg-glass",
            selector: 'form[aria-label="Ask a question"].lg-glass',
            hasRim: true,
          },
          {
            label: "Simpler visual .lg-btn-glass",
            selector: '[data-testid="still-confused-btn"].lg-btn-glass',
            hasRim: true,
          },
          {
            label: "Sources pill .lg-glass-pill",
            selector: '[data-testid="sources-trigger"].lg-glass-pill',
            hasRim: true,
          },
        ]);
        assertOpaqueFallbacks(studioReports, `Lesson 1 ${theme}`);
        await closeLessonSteps(page);

        if (theme === "dark") {
          const reducedTransStudioContrasts = await measureGlassContrast(page, [
            {
              label: "Header breadcrumb pill",
              selector: '[data-testid="lesson-breadcrumb-trigger"]',
            },
            {
              label: "Header lesson-step-trigger",
              selector: '[data-testid="lesson-step-trigger"]',
            },
            {
              label: "Simpler visual .lg-btn-glass",
              selector: '[data-testid="still-confused-btn"].lg-btn-glass',
            },
          ]);
          for (const report of reducedTransStudioContrasts) {
            expect(
              report.found,
              `Missing contrast target "${report.label}" (Lesson 1 dark prefers-reduced-transparency)`,
            ).toBe(true);
            expect(
              report.ratio,
              `WCAG AA contrast failure on "${report.label}" (Lesson 1 dark prefers-reduced-transparency): ${report.ratio}:1 < 4.5:1 (fg=${report.foreground} on bg=${report.background})`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }

        // SourcesSheet (.lg-glass-sheet)
        await shown(page, "sources-trigger").click();
        await expect(page.locator("#evidence-drawer")).toBeVisible();
        const sourcesReports = await inspectGlassSurfaces(page, [
          {
            label: "SourcesSheet .lg-glass-sheet",
            selector: "#evidence-drawer.lg-glass-sheet",
            hasRim: true,
          },
        ]);
        assertOpaqueFallbacks(sourcesReports, `SourcesSheet ${theme}`);
        await page.keyboard.press("Escape");
        await expect(page.locator("#evidence-drawer")).toBeHidden();

        // SyllabusDrawer (.lg-glass-sheet, .lg-glass-tile, .lg-glass-tile-active, .lg-glass-segment, .lg-glass-segment-active)
        await shown(page, "lesson-breadcrumb-trigger").click();
        const syllabus = page.getByRole("complementary", { name: "Course syllabus" });
        await expect(syllabus).toBeVisible();

        const syllabusReports = await inspectGlassSurfaces(page, [
          {
            label: "SyllabusDrawer .lg-glass-sheet",
            selector: 'aside[aria-label="Course syllabus"].lg-glass-sheet',
            hasRim: true,
          },
          {
            label: "SyllabusDrawer .lg-glass-tile",
            selector:
              'aside[aria-label="Course syllabus"] .lg-glass-tile:not(.lg-glass-tile-active)',
            hasRim: false,
          },
          {
            label: "SyllabusDrawer .lg-glass-tile-active",
            selector: 'aside[aria-label="Course syllabus"] .lg-glass-tile-active',
            hasRim: false,
          },
          {
            label: "SyllabusDrawer .lg-glass-segment",
            selector: 'aside[aria-label="Course syllabus"] .lg-glass-segment',
            hasRim: false,
          },
          {
            label: "SyllabusDrawer .lg-glass-segment-active",
            selector: 'aside[aria-label="Course syllabus"] .lg-glass-segment-active',
            hasRim: false,
          },
        ]);
        assertOpaqueFallbacks(syllabusReports, `SyllabusDrawer ${theme}`);
        const syllabusTrackBg = syllabusReports[3]?.backgroundColor;
        const syllabusActiveBg = syllabusReports[4]?.backgroundColor;
        expect(
          syllabusActiveBg,
          `Expected distinct .lg-glass-segment-active vs .lg-glass-segment in SyllabusDrawer (${theme}): active=${syllabusActiveBg}, track=${syllabusTrackBg}`,
        ).not.toBe(syllabusTrackBg);

        if (theme === "dark") {
          const reducedTransSyllabusContrasts = await measureGlassContrast(page, [
            {
              label: "SyllabusDrawer .lg-glass-segment-active",
              selector: 'aside[aria-label="Course syllabus"] .lg-glass-segment-active',
            },
          ]);
          for (const report of reducedTransSyllabusContrasts) {
            expect(
              report.found,
              `Missing contrast target "${report.label}" (SyllabusDrawer dark prefers-reduced-transparency)`,
            ).toBe(true);
            expect(
              report.ratio,
              `WCAG AA contrast failure on "${report.label}" (SyllabusDrawer dark prefers-reduced-transparency): ${report.ratio}:1 < 4.5:1 (fg=${report.foreground} on bg=${report.background})`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }

        await page.keyboard.press("Escape");
        await expect(syllabus).toBeHidden();
      }
      await switchTheme(page, "light");
    } finally {
      await cdp.send("Emulation.setEmulatedMedia", { features: [] }).catch(() => undefined);
      await cdp.detach().catch(() => undefined);
    }
  });

  test("prefers-contrast: more enforces opaque fallbacks, crisp >= 1px borders, and distinct active segments in Light and Dark modes", async ({
    page,
    request,
  }) => {
    await resetOfflineLearner(request, BACKEND_URL);
    await page.setViewportSize(VIEWPORTS.desktop);

    const assertHighContrast = (reports: GlassSurfaceReport[], contextLabel: string) => {
      for (const surface of reports) {
        expect(surface.found, `Missing glass element "${surface.label}" (${contextLabel})`).toBe(
          true,
        );
        expect(
          surface.backdropFilter,
          `Expected backdropFilter === "none" under prefers-contrast: more on "${surface.label}" (${contextLabel})`,
        ).toBe("none");
        expect(
          surface.bgAlpha,
          `Expected opaque alpha >= 0.99 under prefers-contrast: more on "${surface.label}" (${contextLabel}), got ${surface.backgroundColor}`,
        ).toBeGreaterThanOrEqual(0.99);
        expect(
          surface.borderTopWidth,
          `Expected crisp borderTopWidth >= 1px under prefers-contrast: more on "${surface.label}" (${contextLabel}), got ${surface.borderTopWidth}px`,
        ).toBeGreaterThanOrEqual(1);
        if (surface.hasRim) {
          expect(
            surface.beforeDisplay,
            `Expected ::before suppressed under prefers-contrast: more on "${surface.label}" (${contextLabel})`,
          ).toBe("none");
        }
      }
    };

    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-contrast", value: "more" }],
      });

      await page.goto(LESSON_1_URL);
      await lessonWorkspaceReady(page);
      await settled(page);

      for (const theme of ["light", "dark"] as const) {
        await switchTheme(page, theme);

        await openLessonSteps(page);
        const studioReports = await inspectGlassSurfaces(page, [
          { label: "StudioHeader .lg-glass-bar", selector: "header.lg-glass-bar", hasRim: true },
          {
            label: "Breadcrumb .lg-glass-pill",
            selector: '[data-testid="lesson-breadcrumb-trigger"].lg-glass-pill',
            hasRim: true,
          },
          {
            label: "LessonStepPopover .lg-glass-popover",
            selector: '[role="dialog"].lg-glass-popover',
            hasRim: true,
          },
          {
            label: "Composer .lg-glass",
            selector: 'form[aria-label="Ask a question"].lg-glass',
            hasRim: true,
          },
          {
            label: "Simpler visual .lg-btn-glass",
            selector: '[data-testid="still-confused-btn"].lg-btn-glass',
            hasRim: true,
          },
        ]);
        assertHighContrast(studioReports, `Lesson 1 ${theme}`);
        await closeLessonSteps(page);

        if (theme === "dark") {
          const highContrastStudioContrasts = await measureGlassContrast(page, [
            {
              label: "Header breadcrumb pill",
              selector: '[data-testid="lesson-breadcrumb-trigger"]',
            },
            {
              label: "Header lesson-step-trigger",
              selector: '[data-testid="lesson-step-trigger"]',
            },
            {
              label: "Simpler visual .lg-btn-glass",
              selector: '[data-testid="still-confused-btn"].lg-btn-glass',
            },
          ]);
          for (const report of highContrastStudioContrasts) {
            expect(
              report.found,
              `Missing contrast target "${report.label}" (Lesson 1 dark prefers-contrast: more)`,
            ).toBe(true);
            expect(
              report.ratio,
              `WCAG AA contrast failure on "${report.label}" (Lesson 1 dark prefers-contrast: more): ${report.ratio}:1 < 4.5:1 (fg=${report.foreground} on bg=${report.background})`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }

        await shown(page, "lesson-breadcrumb-trigger").click();
        const syllabus = page.getByRole("complementary", { name: "Course syllabus" });
        await expect(syllabus).toBeVisible();
        const syllabusReports = await inspectGlassSurfaces(page, [
          {
            label: "SyllabusDrawer .lg-glass-sheet",
            selector: 'aside[aria-label="Course syllabus"].lg-glass-sheet',
            hasRim: true,
          },
          {
            label: "SyllabusDrawer .lg-glass-tile",
            selector:
              'aside[aria-label="Course syllabus"] .lg-glass-tile:not(.lg-glass-tile-active)',
            hasRim: false,
          },
          {
            label: "SyllabusDrawer .lg-glass-segment",
            selector: 'aside[aria-label="Course syllabus"] .lg-glass-segment',
            hasRim: false,
          },
          {
            label: "SyllabusDrawer .lg-glass-segment-active",
            selector: 'aside[aria-label="Course syllabus"] .lg-glass-segment-active',
            hasRim: false,
          },
        ]);
        assertHighContrast(syllabusReports, `SyllabusDrawer ${theme}`);
        expect(
          syllabusReports[3]?.backgroundColor,
          `Expected distinct active segment under prefers-contrast: more (${theme})`,
        ).not.toBe(syllabusReports[2]?.backgroundColor);

        if (theme === "dark") {
          const highContrastSyllabusContrasts = await measureGlassContrast(page, [
            {
              label: "SyllabusDrawer .lg-glass-segment-active",
              selector: 'aside[aria-label="Course syllabus"] .lg-glass-segment-active',
            },
          ]);
          for (const report of highContrastSyllabusContrasts) {
            expect(
              report.found,
              `Missing contrast target "${report.label}" (SyllabusDrawer dark prefers-contrast: more)`,
            ).toBe(true);
            expect(
              report.ratio,
              `WCAG AA contrast failure on "${report.label}" (SyllabusDrawer dark prefers-contrast: more): ${report.ratio}:1 < 4.5:1 (fg=${report.foreground} on bg=${report.background})`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }

        await page.keyboard.press("Escape");
        await expect(syllabus).toBeHidden();
      }
      await switchTheme(page, "light");
    } finally {
      await cdp.send("Emulation.setEmulatedMedia", { features: [] }).catch(() => undefined);
      await cdp.detach().catch(() => undefined);
    }
  });

  test("key Liquid Glass controls achieve WCAG AA >= 4.5:1 runtime text contrast in Light and Dark themes", async ({
    page,
    request,
  }) => {
    await resetOfflineLearner(request, BACKEND_URL);
    await page.setViewportSize(VIEWPORTS.desktop);

    const assertAaContrast = (reports: ContrastReport[], contextLabel: string) => {
      for (const report of reports) {
        expect(report.found, `Missing contrast target "${report.label}" (${contextLabel})`).toBe(
          true,
        );
        expect(
          report.ratio,
          `WCAG AA contrast failure on "${report.label}" (${contextLabel}): ${report.ratio}:1 < 4.5:1 (fg=${report.foreground} on bg=${report.background})`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    };

    // 1. Lesson Studio controls: breadcrumb pill, lesson-step-trigger, .lg-btn-primary CTA,
    //    .lg-btn-glass (Simpler visual), and SyllabusDrawer .lg-glass-segment-active
    await page.goto(LESSON_1_URL);
    await lessonWorkspaceReady(page);
    await settled(page);
    // Complete Step 1's active check so the primary Continue CTA is enabled (WCAG 1.4.3 exempts disabled controls).
    await seen(page, '[data-widget="PredictCheckCard"]')
      .getByRole("button", { name: /Record and organize past money moves fairly under steady rules/i })
      .click();
    await expect(cta(page)).toBeEnabled();
    await settled(page);

    for (const theme of ["light", "dark"] as const) {
      await switchTheme(page, theme);

      const studioContrasts = await measureGlassContrast(page, [
        {
          label: "Header breadcrumb pill",
          selector: '[data-testid="lesson-breadcrumb-trigger"]',
        },
        {
          label: "Header lesson-step-trigger",
          selector: '[data-testid="lesson-step-trigger"]',
        },
        {
          label: "Conversational .lg-btn-primary CTA",
          selector: 'main[aria-label="Conversation"] [data-cta].lg-btn-primary',
        },
        {
          label: "Simpler visual .lg-btn-glass",
          selector: '[data-testid="still-confused-btn"].lg-btn-glass',
        },
      ]);
      assertAaContrast(studioContrasts, `Lesson 1 ${theme}`);

      await shown(page, "lesson-breadcrumb-trigger").click();
      const syllabus = page.getByRole("complementary", { name: "Course syllabus" });
      await expect(syllabus).toBeVisible();
      const segmentContrasts = await measureGlassContrast(page, [
        {
          label: "SyllabusDrawer .lg-glass-segment-active",
          selector: 'aside[aria-label="Course syllabus"] .lg-glass-segment-active',
        },
      ]);
      assertAaContrast(segmentContrasts, `SyllabusDrawer ${theme}`);
      await page.keyboard.press("Escape");
      await expect(syllabus).toBeHidden();
    }
    await switchTheme(page, "light");

    // 2. /login SignInCard text (heading, body copy, footer text) + Continue with Google .lg-btn-glass
    await page.goto("/login");
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    for (const theme of ["light", "dark"] as const) {
      await switchTheme(page, theme);
      const loginContrasts = await measureGlassContrast(page, [
        { label: "SignInCard heading", selector: "section.lg-glass-sheet h1" },
        { label: "SignInCard subtitle", selector: "section.lg-glass-sheet p" },
        { label: "SignInCard legal footer", selector: "section.lg-glass-sheet > p" },
        { label: "SignInCard Continue with Google .lg-btn-glass", selector: "button.lg-btn-glass" },
      ]);
      assertAaContrast(loginContrasts, `/login ${theme}`);
    }
    await switchTheme(page, "light");

    // 3. Homepage (/) in dark mode: header nav links, HeroStory .lg-glass title/copy, and .scoped-obsidian CTAs
    await page.goto("/");
    await expect(
      page.locator('[aria-label="Interactive learning story preview"].lg-glass'),
    ).toBeVisible();
    await switchTheme(page, "dark");
    const homeDarkContrasts = await measureGlassContrast(page, [
      { label: "SiteHeader .rex-glass-nav brand link", selector: "header.rex-glass-nav a" },
      {
        label: "SiteHeader .rex-glass-nav route link",
        selector: "header.rex-glass-nav nav a.rex-route-link",
      },
      {
        label: "HeroStory .lg-glass prompt title",
        selector: '[aria-label="Interactive learning story preview"].lg-glass .lg-glass-tint',
      },
      {
        label: "HeroStory .lg-glass body copy",
        selector: '[aria-label="Interactive learning story preview"].lg-glass [role="tabpanel"] p',
      },
      {
        label: "HeroStory .lg-glass chapter heading",
        selector: '[aria-label="Interactive learning story preview"].lg-glass h3',
      },
      {
        label: "Closing .scoped-obsidian primary CTA link",
        selector: ".scoped-obsidian a.lg-btn-ink",
      },
      {
        label: "Closing .scoped-obsidian secondary CTA link",
        selector: ".scoped-obsidian a.lg-btn-glass",
      },
    ]);
    assertAaContrast(homeDarkContrasts, "/ dark");
    await switchTheme(page, "light");

    // 4. Course Journey (/learn) in dark mode: hero .lg-glass-card heading/copy & course cards on deep navy
    await page.goto("/learn");
    await journeyReady(page);
    await switchTheme(page, "dark");
    const journeyDarkContrasts = await measureGlassContrast(page, [
      {
        label: "Journey hero .lg-glass-card heading",
        selector: 'section[aria-label="Course journey summary"].lg-glass-card h1',
      },
      {
        label: "Journey hero .lg-glass-card copy",
        selector: 'section[aria-label="Course journey summary"].lg-glass-card p',
      },
      {
        label: "Journey hero primary CTA",
        selector: '[data-testid="journey-primary-cta"]',
      },
      {
        label: "Journey unlocked course .lg-glass-card heading",
        selector: 'ol[aria-label="Courses in order"] li.lg-glass-card h2',
      },
      {
        label: "Journey unlocked course .lg-glass-card tagline",
        selector: 'ol[aria-label="Courses in order"] li.lg-glass-card p',
      },
      {
        label: "Journey locked course .lg-glass-tile heading",
        selector: 'ol[aria-label="Courses in order"] li.lg-glass-tile h2',
      },
      {
        label: "Journey locked course .lg-glass-tile tagline",
        selector: 'ol[aria-label="Courses in order"] li.lg-glass-tile p',
      },
    ]);
    assertAaContrast(journeyDarkContrasts, "/learn dark");
    await switchTheme(page, "light");
  });

  test("prefers-reduced-motion: reduce collapses durations <= 0.001s, forces scrollBehavior auto, and pauses Hero Story", async ({
    page,
    request,
  }) => {
    await resetOfflineLearner(request, BACKEND_URL);
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.emulateMedia({ reducedMotion: "reduce" });

    await page.goto("/");
    const rootScrollHome = await page.evaluate(
      () => window.getComputedStyle(document.documentElement).scrollBehavior,
    );
    expect(rootScrollHome).toBe("auto");

    const story = page.locator('[aria-label="Interactive learning story preview"]');
    await story.scrollIntoViewIfNeeded();
    const tabs = story.getByRole("tablist", { name: "Preview chapters" });
    const chapter1 = tabs.getByRole("tab", { name: "Plain English" });
    const playbackBtn = story.getByRole("button", {
      name: /Play automatic story preview|Pause automatic story preview/i,
    });

    await expect(chapter1).toHaveAttribute("aria-selected", "true");
    await expect(playbackBtn).toHaveAttribute("data-playback-control", "true");
    await expect(playbackBtn).toHaveAttribute("aria-pressed", "true");
    await expect(playbackBtn.locator('[data-progress-ring="true"]')).toHaveCount(1);

    // Move mouse away and wait past one full 6.5s interval: Hero Story must NOT auto-advance.
    await page.mouse.move(8, 8);
    await page.waitForTimeout(7_000);
    await expect(chapter1).toHaveAttribute("aria-selected", "true");

    // /learn and Lesson 1 enforce scrollBehavior: auto and computed durations <= 0.001s.
    await page.goto("/learn");
    await journeyReady(page);
    await page.goto(LESSON_1_URL);
    await lessonWorkspaceReady(page);
    await settled(page);
    // Complete Step 1's active check so the primary Continue CTA is enabled (WCAG 1.4.3 exempts disabled controls).
    await seen(page, '[data-widget="PredictCheckCard"]')
      .getByRole("button", { name: /Record and organize past money moves fairly under steady rules/i })
      .click();
    await expect(cta(page)).toBeEnabled();
    await settled(page);

    await openLessonSteps(page);
    const motionReport = await page.evaluate(() => {
      const parseMaxSeconds = (raw: string): number =>
        Math.max(
          0,
          ...raw.split(",").map((part) => {
            const trimmed = part.trim();
            if (trimmed.endsWith("ms")) return Number.parseFloat(trimmed) / 1000;
            if (trimmed.endsWith("s")) return Number.parseFloat(trimmed);
            return Number.parseFloat(trimmed) || 0;
          }),
        );

      const isVisible = (el: HTMLElement) => {
        const s = window.getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
      };

      const selectors = [
        "header.lg-glass-bar",
        '[data-testid="lesson-breadcrumb-trigger"]',
        '[data-testid="lesson-step-trigger"]',
        '[role="dialog"].lg-glass-popover',
        '[data-testid="still-confused-btn"]',
        'main[aria-label="Conversation"] [data-cta]',
        'form[aria-label="Ask a question"].lg-glass',
        '[data-testid="sources-trigger"]',
      ];

      return {
        scrollBehavior: window.getComputedStyle(document.documentElement).scrollBehavior,
        controls: selectors.map((sel) => {
          const el = Array.from(document.querySelectorAll<HTMLElement>(sel)).find(isVisible);
          if (!el) return { sel, found: false, maxTransition: 0, maxAnimation: 0 };
          const style = window.getComputedStyle(el);
          return {
            sel,
            found: true,
            maxTransition: parseMaxSeconds(style.transitionDuration),
            maxAnimation: parseMaxSeconds(style.animationDuration),
          };
        }),
      };
    });

    expect(motionReport.scrollBehavior).toBe("auto");
    for (const control of motionReport.controls) {
      expect(control.found, `Missing control ${control.sel} under reducedMotion`).toBe(true);
      expect(
        control.maxTransition,
        `Expected transitionDuration <= 0.001s on ${control.sel}, got ${control.maxTransition}s`,
      ).toBeLessThanOrEqual(0.001);
      expect(
        control.maxAnimation,
        `Expected animationDuration <= 0.001s on ${control.sel}, got ${control.maxAnimation}s`,
      ).toBeLessThanOrEqual(0.001);
    }
    await closeLessonSteps(page);
  });

  test("Mobile (390x844) interactive controls satisfy touch-target ergonomics without crowding or overflow", async ({
    page,
    request,
  }) => {
    await resetOfflineLearner(request, BACKEND_URL);
    await page.setViewportSize(VIEWPORTS.mobile);

    // 1. Lesson Studio mobile controls (signed-out)
    await page.goto(LESSON_1_URL);
    await lessonWorkspaceReady(page);
    await assertSingleRowChrome(page, "Mobile touch targets");
    await settled(page);
    await assertViewportFit(page, { label: "Mobile touch targets (Lesson 1)" });

    const backLink = page.getByRole("link", { name: "Back to lessons" });
    const breadcrumb = shown(page, "lesson-breadcrumb-trigger");
    const stepTrigger = shown(page, "lesson-step-trigger");
    const themeToggle = page.getByRole("button", { name: "Dark mode" }).first();
    const moreBtn = shown(page, "lesson-more-menu");

    const headerBoxes = await Promise.all([
      backLink.boundingBox(),
      breadcrumb.boundingBox(),
      stepTrigger.boundingBox(),
      themeToggle.boundingBox(),
      moreBtn.boundingBox(),
    ]);
    const headerLabels = ["Back to lessons", "Breadcrumb", "Step trigger", "Dark mode", "More menu"];

    for (const [index, box] of headerBoxes.entries()) {
      expect(box, `Missing mobile box for ${headerLabels[index]}`).not.toBeNull();
      expect(
        box!.width,
        `${headerLabels[index]} width ${box!.width} < 24px WCAG 2.5.8 AA`,
      ).toBeGreaterThanOrEqual(24);
      expect(
        box!.height,
        `${headerLabels[index]} height ${box!.height} < 30px mobile touch ergonomics`,
      ).toBeGreaterThanOrEqual(30);
      expect(box!.x).toBeGreaterThanOrEqual(-1);
      expect(box!.x + box!.width).toBeLessThanOrEqual(VIEWPORTS.mobile.width + 1);
    }
    for (let i = 0; i < headerBoxes.length - 1; i += 1) {
      assertNoOverlap(
        headerBoxes[i],
        headerBoxes[i + 1],
        `Mobile header ${headerLabels[i]} vs ${headerLabels[i + 1]}`,
      );
    }

    // Tutor tab primary action controls + pane tabs + Send button
    await thread(page).evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    const paneTabs = page.getByRole("tablist", { name: "Workspace panes" });
    const mobileControls = [
      { label: "Tutor tab", locator: paneTabs.getByRole("tab", { name: "Tutor" }) },
      { label: "Visual tab", locator: paneTabs.getByRole("tab", { name: "Visual" }) },
      { label: "Conversational [data-cta]", locator: cta(page) },
      { label: "Simpler visual button", locator: shown(page, "still-confused-btn") },
      { label: "Composer Send", locator: page.getByRole("button", { name: "Send" }) },
    ];
    for (const { label, locator } of mobileControls) {
      await expect(locator).toBeVisible();
      const box = await locator.boundingBox();
      expect(box, `Missing mobile box for ${label}`).not.toBeNull();
      expect(box!.width, `${label} width ${box!.width} < 24px`).toBeGreaterThanOrEqual(24);
      expect(box!.height, `${label} height ${box!.height} < 30px`).toBeGreaterThanOrEqual(30);
      expect(box!.x + box!.width).toBeLessThanOrEqual(VIEWPORTS.mobile.width + 1);
    }

    // LessonStepPopover rows fit inside 390px viewport with comfortable touch height
    const stepsNav = await openLessonSteps(page);
    const step1Box = await stepsNav.getByRole("button", { name: /^Step 1: / }).boundingBox();
    expect(step1Box).not.toBeNull();
    expect(step1Box!.height).toBeGreaterThanOrEqual(32);
    expect(step1Box!.x).toBeGreaterThanOrEqual(-1);
    expect(step1Box!.x + step1Box!.width).toBeLessThanOrEqual(VIEWPORTS.mobile.width + 1);
    await closeLessonSteps(page);

    // Visual tab floating Sources pill
    await paneTabs.getByRole("tab", { name: "Visual" }).click();
    const sourcesBox = await shown(page, "sources-trigger").boundingBox();
    expect(sourcesBox).not.toBeNull();
    expect(sourcesBox!.height).toBeGreaterThanOrEqual(30);
    expect(sourcesBox!.x + sourcesBox!.width).toBeLessThanOrEqual(VIEWPORTS.mobile.width + 1);

    // 2. Signed-in mobile studio header avatar (>= 24x24 WCAG 2.5.8 AA, zero overlap with step trigger)
    await page.goto(`${SIGNED_IN_URL}${LESSON_1_URL}`);
    await lessonWorkspaceReady(page);
    await settled(page);
    const signedInStepBox = await shown(page, "lesson-step-trigger").boundingBox();
    const avatarBox = await page.getByRole("button", { name: "Account menu" }).boundingBox();
    expect(avatarBox).not.toBeNull();
    expect(avatarBox!.width).toBeGreaterThanOrEqual(24);
    expect(avatarBox!.height).toBeGreaterThanOrEqual(24);
    assertNoOverlap(signedInStepBox, avatarBox, "Mobile signed-in step trigger vs Account avatar");
  });

  test("Hero Story auto-advances without shifting scrollY, pauses off-screen via IntersectionObserver, and yields instantly to interaction", async ({
    page,
  }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");

    const story = page.locator('[aria-label="Interactive learning story preview"]');
    // Jump instantly so html { scroll-behavior: smooth } does not skew scrollY measurements.
    await story.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    // Ensure pointer and focus are outside the showcase so hover/focus do not pause playback.
    await page.mouse.move(8, 8);
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });

    const tabs = story.getByRole("tablist", { name: "Preview chapters" });
    const chapter1 = tabs.getByRole("tab", { name: "Plain English" });
    const chapter2 = tabs.getByRole("tab", { name: "Live Models" });
    const pauseBtn = story.getByRole("button", { name: /Pause automatic story preview/i });

    await expect(chapter1).toHaveAttribute("aria-selected", "true");
    await expect(pauseBtn).toHaveAttribute("data-playback-control", "true");
    await expect(pauseBtn).toHaveAttribute("aria-pressed", "false");
    await expect(pauseBtn).toHaveText("");
    await expect(pauseBtn.locator('[data-progress-ring="true"]')).toHaveCount(1);

    // Clicking Pause then Play while leaving pointer & focus on the circular orb must toggle
    // aria-pressed cleanly (true -> false) without trapping or blocking auto-advance.
    await pauseBtn.click();
    const resumeOrb = story.getByRole("button", { name: /Play automatic story preview/i });
    await expect(resumeOrb).toHaveAttribute("aria-pressed", "true");
    await expect(resumeOrb.locator('[data-progress-ring="true"]')).toHaveCount(1);

    await resumeOrb.click();
    await expect(pauseBtn).toHaveAttribute("aria-pressed", "false");
    await expect(pauseBtn).toBeFocused();
    await expect(pauseBtn.locator('[data-progress-ring="true"]')).toHaveCount(1);

    const scrollBefore = await page.evaluate(() => window.scrollY);

    // Wait for natural 6.5s auto-advance from Chapter 1 to Chapter 2 (even with focus & pointer on orb).
    await expect(chapter2).toHaveAttribute("aria-selected", "true", { timeout: 10_000 });

    // Auto-advance must NEVER hijack or shift window.scrollY.
    const scrollAfter = await page.evaluate(() => window.scrollY);
    expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThanOrEqual(1);

    // Scroll showcase off-screen to footer -> IntersectionObserver pauses auto-advance.
    await page.evaluate(() =>
      window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }),
    );
    await page.waitForTimeout(7_200);
    await expect(chapter2).toHaveAttribute("aria-selected", "true");

    // Scroll back into view and interact with slider -> immediate permanent human pause.
    await story.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await story.getByRole("slider", { name: "Annual return" }).fill("10");
    const playBtn = story.getByRole("button", { name: /Play automatic story preview/i });
    await expect(playBtn).toHaveAttribute("aria-pressed", "true");

    // Verify showcase stays yielded on Chapter 2 after moving mouse away.
    await page.mouse.move(8, 8);
    await page.waitForTimeout(1_500);
    await expect(chapter2).toHaveAttribute("aria-selected", "true");
    await expect(playBtn).toHaveAttribute("aria-pressed", "true");
  });
});
