/**
 * Comprehensive public storefront (/), curriculum catalog (/curriculum), how-it-works
 * (/how-it-works), redirects (/lessons -> /curriculum, /widgets -> /how-it-works),
 * multi-viewport reflow, mobile navigation sheet & keyboard focus, CTA hit targets,
 * dark mode contrast, axe WCAG 2.2 AA scan, and signed-in learner roundtrip.
 */
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

import {
  assertCleanDiagnostics,
  assertNoHorizontalOverflow,
  expect,
  firstLessonIds,
  lessonPath,
  test,
  VIEWPORTS,
  type E2EFixtures,
} from "./fixtures";
import {
  ACCOUNT_MENU_LABEL,
  closeAccountMenu,
  expectQuietHeader,
  openAccountMenu,
} from "./helpers/chrome";
import { assertHeaderLayout, chooseThemeFromAccountMenu, expectTheme, fontsSettled } from "./helpers/layout";

type Page = E2EFixtures["signedInPage"];
type Locator = ReturnType<Page["locator"]>;

interface AxeViolation {
  id: string;
  impact?: string;
  description: string;
  nodes: Array<{ target: string[] }>;
}

function trackApiRequests(page: Page): string[] {
  const apiRequests: string[] = [];
  page.on("request", (req) => {
    const pathname = new URL(req.url()).pathname;
    if (pathname.startsWith("/api/")) {
      apiRequests.push(`${req.method()} ${pathname}`);
    }
  });
  return apiRequests;
}

function resolveAxeScriptPath(): string {
  const roots = [
    path.resolve(__dirname, "../node_modules"),
    path.resolve(process.cwd(), "node_modules"),
    path.resolve(process.cwd(), "web/node_modules"),
  ];
  try {
    return require.resolve("axe-core/axe.min.js", { paths: roots });
  } catch {
    for (const root of roots) {
      const pnpmDir = path.join(root, ".pnpm");
      if (!existsSync(pnpmDir)) continue;
      const match = readdirSync(pnpmDir).find((entry) => entry.startsWith("axe-core@"));
      if (match) {
        const candidate = path.join(pnpmDir, match, "node_modules/axe-core/axe.min.js");
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  throw new Error("Could not locate axe-core/axe.min.js inside web/node_modules.");
}

async function runAxeWcag22AA(page: Page, label: string): Promise<void> {
  const axePath = resolveAxeScriptPath();
  await page.addScriptTag({ path: axePath });
  // Wait for finite CSS entrance animations (e.g. .rex-stagger-in) to settle so axe measures final opacity.
  await page.evaluate(async () => {
    const finite = document
      .getAnimations()
      .filter((anim) => anim.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.all(finite.map((anim) => anim.finished.catch(() => {})));
  });

  const violations = await page.evaluate(async () => {
    const win = window as unknown as {
      axe: {
        run: (
          ctx: Document,
          opts: { runOnly: { type: string; values: string[] } },
        ) => Promise<{ violations: AxeViolation[] }>;
      };
    };
    const result = await win.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      },
    });
    return result.violations;
  });
  const formatted = violations.map(
    (v) => `${v.id} (${v.impact ?? "unknown"}): ${v.description} [${v.nodes.map((n) => n.target.join(" ")).join(", ")}]`,
  );
  expect(formatted, `${label}: axe WCAG 2.2 AA violations`).toEqual([]);
}

async function measureHitHeight(locator: Locator): Promise<number> {
  return locator.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const cx = Math.min(window.innerWidth - 1, Math.max(1, rect.left + rect.width / 2));
    const hits = (y: number) => {
      if (y < 0 || y >= window.innerHeight) return false;
      const top = document.elementFromPoint(cx, y);
      return Boolean(top && (top === el || el.contains(top)));
    };
    let topEdge = rect.top;
    while (topEdge - 1 >= 0 && hits(topEdge - 1)) {
      topEdge -= 1;
    }
    let bottomEdge = rect.bottom;
    while (bottomEdge + 1 < window.innerHeight && hits(bottomEdge + 1)) {
      bottomEdge += 1;
    }
    return Math.max(rect.height, bottomEdge - topEdge);
  });
}

async function expectHitHeightAtLeast(locator: Locator, minPx: number, label: string): Promise<void> {
  await expect(locator, label).toBeVisible();
  const height = await measureHitHeight(locator);
  expect(height, `${label}: hit height ${height}px < ${minPx}px`).toBeGreaterThanOrEqual(minPx);
}

async function measureContrastRatio(locator: Locator): Promise<{ ratio: number; fg: string; bg: string }> {
  return locator.evaluate((el) => {
    type Rgba = [number, number, number, number];
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("2d canvas unavailable");
    const parse = (css: string): Rgba => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "rgba(0, 0, 0, 0)";
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    };
    const over = (top: Rgba, bottom: Rgba): Rgba => {
      const a = top[3] + bottom[3] * (1 - top[3]);
      if (a === 0) return [0, 0, 0, 0];
      const mix = (i: number) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a;
      return [mix(0), mix(1), mix(2), a];
    };
    const luminance = (c: Rgba) => {
      const [r, g, b] = [c[0], c[1], c[2]].map((v) => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const COLOR_RE = /(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|#[0-9a-f]{3,8}\b/gi;
    const chain: Element[] = [];
    for (let node: Element | null = el; node; node = node.parentElement) chain.unshift(node);
    const dark = document.documentElement.dataset.theme === "dark";
    let layers: Rgba[] = [dark ? [0, 0, 0, 1] : [255, 255, 255, 1]];
    let opacity = 1;
    for (const node of chain) {
      const style = window.getComputedStyle(node);
      opacity *= Number(style.opacity);
      const fade = (c: Rgba): Rgba => [c[0], c[1], c[2], c[3] * opacity];
      const fill = fade(parse(style.backgroundColor));
      const stops = (style.backgroundImage.match(COLOR_RE) ?? []).map((stop) => fade(parse(stop)));
      layers = layers
        .flatMap((base) => {
          const filled = over(fill, base);
          return stops.length > 0 ? stops.map((stop) => over(stop, filled)) : [filled];
        })
        .slice(0, 48);
    }
    const textColor = window.getComputedStyle(el).color;
    const fgRaw = parse(textColor);
    let worst = Number.POSITIVE_INFINITY;
    let worstBg = layers[0];
    for (const base of layers) {
      const fg = over([fgRaw[0], fgRaw[1], fgRaw[2], fgRaw[3] * opacity], base);
      const [hi, lo] = [luminance(fg), luminance(base)].sort((a, b) => b - a);
      const ratio = (hi + 0.05) / (lo + 0.05);
      if (ratio < worst) {
        worst = ratio;
        worstBg = base;
      }
    }
    return {
      ratio: Math.round(worst * 100) / 100,
      fg: textColor,
      bg: `rgb(${worstBg.slice(0, 3).map(Math.round).join(", ")})`,
    };
  });
}

async function expectContrastAA(locator: Locator, label: string): Promise<void> {
  await expect(locator, label).toBeVisible();
  await locator.evaluate(async (el) => {
    const finite = el
      .getAnimations()
      .filter((anim) => anim.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.all(finite.map((anim) => anim.finished.catch(() => {})));
  });
  const report = await measureContrastRatio(locator);
  expect(report.ratio, `${label}: ${report.ratio}:1 < 4.5:1 (fg ${report.fg} on ${report.bg})`).toBeGreaterThanOrEqual(
    4.5,
  );
}

test.describe("public storefront and catalog", () => {
  test("guest Home interactive preview operates locally with zero /api/ calls", async ({ page }) => {
    const apiRequests = trackApiRequests(page);
    await page.goto("/");

    const showcase = page.locator('[aria-label="Interactive learning story preview"]');
    await expect(showcase).toBeVisible();
    const tablist = showcase.getByRole("tablist", { name: "Preview chapters" });
    const liveTab = tablist.getByRole("tab", { name: "Live Models" });
    await liveTab.click();
    await expect(liveTab).toHaveAttribute("aria-selected", "true");

    const rateSlider = showcase.getByRole("slider", { name: "Discount Rate (%)" });
    await rateSlider.fill("10");
    await expect(rateSlider).toHaveValue("10");
    await expect(showcase).toContainText("$61,446");

    const practiceTab = tablist.getByRole("tab", { name: "Practice Check" });
    await practiceTab.click();
    await expect(practiceTab).toHaveAttribute("aria-selected", "true");
    const panel = showcase.getByRole("tabpanel").last();
    await panel.getByRole("button").first().click();
    await expect(panel.getByRole("status")).toBeVisible();

    expect(apiRequests, "guest Home preview must make zero /api/ requests").toEqual([]);
  });

  test("guest /curriculum makes zero /api/ calls, expands courses via stepper, filters, and toggles all", async ({
    page,
  }) => {
    const apiRequests = trackApiRequests(page);
    await page.goto("/curriculum");

    const header = page.locator("header.rex-glass-nav");
    await expect(header).toBeVisible();
    await expect(header.getByRole("link", { name: "Curriculum", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByRole("heading", { level: 1, name: /Seven courses, in order/i })).toBeVisible();

    const courseCards = page.locator('article[data-testid^="syllabus-course-"]');
    await expect(courseCards).toHaveCount(7);

    const course1Toggle = courseCards.nth(0).locator("button[aria-expanded]");
    const course5Toggle = courseCards.nth(4).locator("button[aria-expanded]");
    await expect(course1Toggle).toHaveAttribute("aria-expanded", "true");
    await expect(course5Toggle).toHaveAttribute("aria-expanded", "false");

    // Stepper jump opens Course 5 directly.
    const stepper = page.locator('ol[aria-label="Course sequence from Course 1 to Course 7"]');
    await stepper.getByRole("button", { name: /Course 5/i }).click();
    await expect(course5Toggle).toHaveAttribute("aria-expanded", "true");
    await expect(courseCards.nth(4).locator('li[data-testid^="syllabus-lesson-"]').first()).toBeVisible();

    await course5Toggle.click();
    await expect(course5Toggle).toHaveAttribute("aria-expanded", "false");

    // Expand all -> 163 lessons; Collapse all -> 0 expanded courses.
    await page.getByRole("button", { name: /^Expand all$/i }).click();
    await expect(page.locator('li[data-testid^="syllabus-lesson-"]')).toHaveCount(163);

    await page.getByRole("button", { name: /^Collapse all$/i }).click();
    for (let i = 0; i < 7; i += 1) {
      await expect(courseCards.nth(i).locator("button[aria-expanded]")).toHaveAttribute("aria-expanded", "false");
    }

    // Track filter + search + Clear filters work purely client-side.
    const trackGroup = page.getByRole("group", { name: "Filter by curriculum track" });
    await trackGroup.getByRole("button").nth(1).click();
    expect(await courseCards.count()).toBeLessThan(7);
    await page.getByRole("button", { name: /Clear filters/i }).click();
    await expect(courseCards).toHaveCount(7);

    expect(apiRequests, "guest /curriculum must make zero /api/ requests").toEqual([]);
  });

  test("redirects /lessons -> /curriculum and /widgets -> /how-it-works, and handles Back/Forward/Refresh", async ({
    page,
    diagnostics,
  }) => {
    const apiRequests = trackApiRequests(page);

    await page.goto("/lessons");
    await expect(page).toHaveURL((url) => url.pathname === "/curriculum");
    await expect(page.getByRole("heading", { level: 1, name: /Seven courses, in order/i })).toBeVisible();

    await page.goto("/widgets");
    await expect(page).toHaveURL((url) => url.pathname === "/how-it-works");
    await expect(
      page.getByRole("heading", { level: 1, name: /Your clinic made a profit\. Where did the cash go\?/i }),
    ).toBeVisible();

    await page.goto("/");
    await page.getByRole("banner").getByRole("link", { name: "Curriculum", exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/curriculum");

    await page.getByRole("banner").getByRole("link", { name: "How It Works", exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/how-it-works");

    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/curriculum");
    await page.goForward();
    await expect(page).toHaveURL((url) => url.pathname === "/how-it-works");
    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/curriculum");

    await page.reload();
    await expect(page).toHaveURL((url) => url.pathname === "/curriculum");
    await expect(
      page.locator('article[data-testid^="syllabus-course-"]').first().locator("button[aria-expanded]"),
    ).toHaveAttribute("aria-expanded", "true");

    expect(apiRequests, "guest public routes must make zero /api/ requests").toEqual([]);
    assertCleanDiagnostics(diagnostics, "back/forward/refresh roundtrip");
  });

  test("multi-viewport layout, 200% zoom reflow, and accessible CTA hit targets on /, /curriculum, and /how-it-works", async ({
    page,
    signedInPage,
  }) => {
    const viewports = [
      { name: "compact-320", width: 320, height: 568 },
      { name: "mobile-390", ...VIEWPORTS.mobile },
      { name: "zoom-200pct-640", width: 640, height: 480 },
      { name: "tablet-768", ...VIEWPORTS.tablet },
      { name: "desktop-1440", ...VIEWPORTS.desktop },
    ] as const;

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of ["/", "/curriculum", "/how-it-works"] as const) {
        await page.goto(route);
        await fontsSettled(page);
        await expectQuietHeader(page, { signedIn: false, label: `guest ${route} ${vp.name}` });
        await assertNoHorizontalOverflow(page, `guest ${route} ${vp.name}`);
        await assertHeaderLayout(page, `guest ${route} ${vp.name}`);
      }
    }

    // Verify generous 44px CTA targets on hero & closing bands and WCAG 2.5.8 (>=24px) header targets.
    for (const vp of [VIEWPORTS.mobile, VIEWPORTS.desktop]) {
      await page.setViewportSize(vp);
      await page.goto("/");
      const header = page.getByRole("banner");
      await expectHitHeightAtLeast(
        header.getByRole("link", { name: "Diversified home", exact: true }),
        24,
        `header logo (${vp.width})`,
      );
      if (vp.width < 768) {
        await expectHitHeightAtLeast(
          header.getByRole("button", { name: "Open navigation menu" }),
          24,
          `header menu button (${vp.width})`,
        );
      } else {
        for (const navLabel of ["Curriculum", "How It Works", "Start Learning"]) {
          await expectHitHeightAtLeast(
            header.getByRole("link", { name: navLabel, exact: true }),
            24,
            `header nav ${navLabel} (${vp.width})`,
          );
        }
      }

      const heroSection = page.locator('section[aria-label="Diversified overview"]');
      const heroCtas = heroSection.locator(".rex-cta-group a");
      expect(await heroCtas.count(), `hero CTAs present (${vp.width})`).toBeGreaterThanOrEqual(2);
      for (let i = 0; i < (await heroCtas.count()); i += 1) {
        const box = await heroCtas.nth(i).boundingBox();
        expect(box?.height ?? 0, `hero CTA ${i + 1} height (${vp.width})`).toBeGreaterThanOrEqual(44);
      }

      const closingSection = page.locator('section[aria-label="Getting started"]');
      const closingCtas = closingSection.locator(".rex-cta-group a");
      expect(await closingCtas.count(), `closing CTAs present (${vp.width})`).toBeGreaterThanOrEqual(2);
      for (let i = 0; i < (await closingCtas.count()); i += 1) {
        const box = await closingCtas.nth(i).boundingBox();
        expect(box?.height ?? 0, `closing CTA ${i + 1} height (${vp.width})`).toBeGreaterThanOrEqual(44);
      }
    }

    // Signed-in desktop header controls meet WCAG 2.5.8 target size.
    await signedInPage.setViewportSize(VIEWPORTS.desktop);
    await signedInPage.goto("/");
    const signedBanner = signedInPage.getByRole("banner");
    await expectHitHeightAtLeast(
      signedBanner.getByRole("link", { name: "Start Learning", exact: true }),
      24,
      "signed-in header Start Learning",
    );
    await expectHitHeightAtLeast(
      signedBanner.getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true }),
      24,
      "signed-in header Account menu",
    );
  });

  test("mobile nav sheet Escape focus restore and desktop signed-in Account menu keyboard navigation", async ({
    page,
    signedInPage,
  }) => {
    await page.setViewportSize(VIEWPORTS.mobile);
    await page.goto("/");
    const guestMenuBtn = page.getByRole("banner").getByRole("button", { name: "Open navigation menu" });
    await guestMenuBtn.click();
    const guestSheet = page.getByRole("dialog", { name: "Mobile navigation" });
    await expect(guestSheet).toBeVisible();
    await expect(guestSheet.getByRole("navigation", { name: "Mobile sections" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(guestSheet).toHaveCount(0);
    await expect(guestMenuBtn).toBeFocused();

    // Signed-in mobile sheet offers Appearance controls + Sign out and restores focus on Escape.
    for (const route of ["/", "/curriculum"] as const) {
      await signedInPage.setViewportSize(VIEWPORTS.mobile);
      await signedInPage.goto(route);
      const navTrigger = signedInPage.getByRole("banner").getByRole("button", { name: "Open navigation menu" });
      await navTrigger.click();
      const sheet = signedInPage.getByRole("dialog", { name: "Mobile navigation" });
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole("group", { name: "Appearance" })).toBeVisible();
      await signedInPage.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
      await expect(navTrigger).toBeFocused();
    }

    // Desktop signed-in Account menu keyboard ArrowDown / ArrowUp / Escape focus restore.
    await signedInPage.setViewportSize(VIEWPORTS.desktop);
    for (const route of ["/", "/curriculum"] as const) {
      await signedInPage.goto(route);
      const accountTrigger = signedInPage
        .getByRole("banner")
        .getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true });
      const accountMenu = signedInPage.getByRole("menu", { name: ACCOUNT_MENU_LABEL });

      await accountTrigger.focus();
      await signedInPage.keyboard.press("ArrowDown");
      await expect(accountMenu).toBeVisible();
      const menuItems = accountMenu.locator('[role^="menuitem"]');
      await expect(menuItems.first()).toBeFocused();
      await signedInPage.keyboard.press("Escape");
      await expect(accountMenu).toHaveCount(0);
      await expect(accountTrigger).toBeFocused();

      await signedInPage.keyboard.press("ArrowUp");
      await expect(accountMenu).toBeVisible();
      await expect(menuItems.last()).toBeFocused();
      await signedInPage.keyboard.press("Escape");
      await expect(accountMenu).toHaveCount(0);
      await expect(accountTrigger).toBeFocused();
    }
  });

  test("dark mode toggle, contrast checks, and axe WCAG 2.2 AA scan on /, /curriculum, and /how-it-works", async ({
    page,
    signedInPage,
  }) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const route of ["/", "/curriculum", "/how-it-works"] as const) {
        await page.goto(route);
        await expectTheme(page, scheme);
        await runAxeWcag22AA(page, `${route} (${scheme})`);
      }

      await page.goto("/");
      await expectContrastAA(page.locator("h1").first(), `Home h1 (${scheme})`);

      await page.goto("/curriculum");
      await expectContrastAA(page.locator("h1").first(), `/curriculum h1 (${scheme})`);
      await expectContrastAA(
        page.locator('article[data-testid^="syllabus-course-"] button[aria-expanded]').first(),
        `/curriculum Course 1 toggle (${scheme})`,
      );

      await page.goto("/how-it-works");
      await expectContrastAA(page.locator("h1").first(), `/how-it-works h1 (${scheme})`);
    }

    // Signed-in dark mode toggle via Account menu persists across /, /curriculum, and /how-it-works.
    await signedInPage.emulateMedia({ colorScheme: "light" });
    await signedInPage.goto("/");
    await expectTheme(signedInPage, "light");
    await chooseThemeFromAccountMenu(signedInPage, "dark");
    await expectContrastAA(signedInPage.locator("h1").first(), "signed-in Home h1 (dark toggle)");
    await signedInPage.goto("/curriculum");
    await expectTheme(signedInPage, "dark");
    await expectContrastAA(signedInPage.locator("h1").first(), "signed-in /curriculum h1 (dark toggle)");
  });

  test("signed-in learner roundtrip: / -> Start Learning -> /learn -> logo -> / and lesson header isolation", async ({
    signedInPage,
  }) => {
    await signedInPage.goto("/");
    await expect(signedInPage).toHaveURL((url) => url.pathname === "/");
    await expectQuietHeader(signedInPage, { signedIn: true, label: "signed-in Home" });

    await signedInPage.getByRole("banner").getByRole("link", { name: "Start Learning", exact: true }).click();
    await expect(signedInPage).toHaveURL((url) => url.pathname === "/learn");
    await expect(
      signedInPage.getByRole("heading", { level: 1, name: "Your course journey" }),
    ).toBeVisible();
    await expectQuietHeader(signedInPage, { signedIn: true, label: "signed-in /learn" });

    await signedInPage.getByRole("banner").getByRole("link", { name: "Diversified home" }).click();
    await expect(signedInPage).toHaveURL((url) => url.pathname === "/");

    const [firstLesson] = firstLessonIds(1);
    await signedInPage.goto(lessonPath(firstLesson));
    const lessonHeader = signedInPage.locator('header[data-variant="lesson"]').filter({ visible: true });
    await expect(lessonHeader).toBeVisible();
    await expectQuietHeader(signedInPage, { signedIn: true, label: "signed-in lesson" });
    await expect(lessonHeader.getByRole("link", { name: "Back to Lessons", exact: true })).toHaveAttribute(
      "href",
      "/learn",
    );
    await expect(lessonHeader.getByRole("link", { name: "How It Works", exact: true })).toHaveCount(0);

    await openAccountMenu(signedInPage);
    await closeAccountMenu(signedInPage);
  });
});
