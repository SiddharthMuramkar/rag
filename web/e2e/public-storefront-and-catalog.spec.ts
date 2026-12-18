/**
 * Comprehensive public storefront (/), catalog (/lessons), redirects, zero-network sample,
 * multi-viewport reflow, mobile drawer mutual exclusion & keyboard focus, 44px CTA targets,
 * dark mode contrast, 200% zoom reflow, axe WCAG 2.2 AA scan, and signed-in roundtrip specs.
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
import { closeAccountMenu, expectQuietHeader, openAccountMenu } from "./helpers/chrome";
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
  const report = await measureContrastRatio(locator);
  expect(report.ratio, `${label}: ${report.ratio}:1 < 4.5:1 (fg ${report.fg} on ${report.bg})`).toBeGreaterThanOrEqual(
    4.5,
  );
}

test.describe("public storefront and catalog", () => {
  test("guest Home makes zero /api/ calls across prediction, preset re-select, slider drag, simpler toggle, and Reset", async ({
    page,
  }) => {
    const apiRequests = trackApiRequests(page);
    await page.goto("/");

    const sample = page.locator("#try-a-lesson");
    const kpiGrid = sample.locator("[data-tvm-kpi-grid]");
    const tutorNote = sample.getByTestId("sample-tutor-note");
    const slider = sample.getByRole("slider", { name: "Discount Rate (%)" });
    await expect(sample).toBeVisible();
    await expect(kpiGrid).toContainText("$787,362");
    await expect(sample).toContainText("8.50%");

    await sample.getByRole("button", { name: /Drops below/i }).click();
    await expect(sample.getByTestId("prediction-feedback")).toContainText("$602,252");
    await expect(sample.getByTestId("sample-takeaway")).toBeVisible();

    const preset15 = sample.getByRole("button", { name: "15%", exact: true });
    await preset15.click();
    await expect(preset15).toHaveAttribute("aria-pressed", "true");
    await expect(kpiGrid).toContainText("$602,252");
    await expect(tutorNote).toContainText("$602,252");
    await expect(sample).toContainText("15.00%");
    await expect(sample).toContainText(/Sample tutor/i);

    await slider.fill("10");
    await expect(slider).toHaveValue("10");
    await expect(sample).toContainText("10.00%");
    await expect(kpiGrid).toContainText("$737,348");
    await expect(kpiGrid).not.toContainText("$602,252");
    await expect(tutorNote).toContainText("$737,348");

    await preset15.click();
    await expect(preset15).toHaveAttribute("aria-pressed", "true");
    await expect(kpiGrid).toContainText("$602,252");
    await expect(kpiGrid).not.toContainText("$737,348");
    await expect(tutorNote).toContainText("$602,252");
    await expect(sample).toContainText("15.00%");

    const simplerToggle = sample.getByRole("button", { name: /Put more simply/i });
    await simplerToggle.click();
    await expect(simplerToggle).toHaveAttribute("aria-pressed", "true");

    await sample.getByRole("button", { name: /^Reset$/i }).click();
    await expect(slider).toHaveValue("8.5");
    await expect(kpiGrid).toContainText("$787,362");
    await expect(tutorNote).toContainText("$787,362");
    await expect(sample).toContainText("8.50%");
    await expect(simplerToggle).toHaveAttribute("aria-pressed", "false");

    expect(apiRequests, "guest Home sample flow must make zero /api/ requests").toEqual([]);
  });

  test("guest /lessons makes zero /api/ calls, expands Class 5 via jump strip, collapses via bottom button, and toggles all", async ({
    page,
  }) => {
    const apiRequests = trackApiRequests(page);
    await page.goto("/lessons");

    const header = page.locator('header[data-variant="public"]');
    await expect(header).toBeVisible();
    await expect(header.getByRole("link", { name: "Lessons", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1, name: /163 lessons/i })).toBeVisible();

    for (let i = 1; i <= 7; i += 1) {
      await expect(page.locator(`#class-${i}`)).toBeVisible();
    }

    const toggles = page.locator("#class-1 button[aria-expanded], #class-2 button[aria-expanded], #class-3 button[aria-expanded], #class-4 button[aria-expanded], #class-5 button[aria-expanded], #class-6 button[aria-expanded], #class-7 button[aria-expanded]");
    await expect(toggles).toHaveCount(7);
    const toggleLabels = await toggles.evaluateAll((buttons) =>
      buttons.map((b) => (b.getAttribute("aria-label") || b.textContent || "").trim()),
    );
    expect(new Set(toggleLabels).size, "each class toggle must have a unique accessible name").toBe(7);

    const class1Toggle = page.locator("#class-1 button[aria-expanded]").first();
    const class5Toggle = page.locator("#class-5 button[aria-expanded]").first();
    await expect(class1Toggle).toHaveAttribute("aria-expanded", "true");
    await expect(class5Toggle).toHaveAttribute("aria-expanded", "false");

    await page.locator('a[href="#class-5"]').first().click();
    await expect(class5Toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#class-5 ol li").first()).toBeVisible();

    await page.locator("#class-5").getByRole("button", { name: /Collapse Class 5/i }).click();
    await expect(class5Toggle).toHaveAttribute("aria-expanded", "false");

    await page.getByRole("button", { name: /Expand all/i }).click();
    for (let i = 1; i <= 7; i += 1) {
      await expect(page.locator(`#class-${i} button[aria-expanded]`).first()).toHaveAttribute("aria-expanded", "true");
    }

    await page.getByRole("button", { name: /Collapse all/i }).click();
    for (let i = 1; i <= 7; i += 1) {
      await expect(page.locator(`#class-${i} button[aria-expanded]`).first()).toHaveAttribute("aria-expanded", "false");
    }

    expect(apiRequests, "guest /lessons catalog must make zero /api/ requests").toEqual([]);
  });

  test("redirects /curriculum -> /lessons and /how-it-works -> /#how-it-works, and handles Back/Forward/Refresh", async ({
    page,
    diagnostics,
  }) => {
    await page.goto("/curriculum");
    await expect(page).toHaveURL((url) => url.pathname === "/lessons");
    await expect(page.getByRole("heading", { level: 1, name: /163 lessons/i })).toBeVisible();

    await page.goto("/how-it-works");
    await expect(page).toHaveURL((url) => url.pathname === "/" && url.hash === "#how-it-works");
    await expect(page.locator("#how-it-works")).toBeVisible();

    await page.goto("/");
    await page.getByRole("banner").getByRole("link", { name: "Lessons", exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/lessons");

    await page.getByRole("banner").getByRole("link", { name: "Home", exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/");

    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/lessons");
    await page.goForward();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/lessons");

    await page.reload();
    await expect(page).toHaveURL((url) => url.pathname === "/lessons");
    await expect(page.locator("#class-1 button[aria-expanded]").first()).toHaveAttribute("aria-expanded", "true");
    assertCleanDiagnostics(diagnostics, "back/forward/refresh roundtrip");
  });

  test("multi-viewport layout, 200% zoom reflow, and 44px CTA hit targets on / and /lessons", async ({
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
      for (const route of ["/", "/lessons"] as const) {
        await page.goto(route);
        await fontsSettled(page);
        await expectQuietHeader(page, { signedIn: false, label: `guest ${route} ${vp.name}` });
        await assertNoHorizontalOverflow(page, `guest ${route} ${vp.name}`);
        await assertHeaderLayout(page, `guest ${route} ${vp.name}`);
      }
    }

    // Verify 44px hit targets for guest CTAs at mobile and desktop
    for (const vp of [VIEWPORTS.mobile, VIEWPORTS.desktop]) {
      await page.setViewportSize(vp);
      await page.goto("/");
      const header = page.getByRole("banner");
      await expectHitHeightAtLeast(
        header.getByRole("link", { name: "Diversified home", exact: true }),
        44,
        `header logo (${vp.width})`,
      );
      await expectHitHeightAtLeast(
        header.getByRole("link", { name: "Sign in", exact: true }),
        44,
        `header Sign in (${vp.width})`,
      );
      if (vp.width < 768) {
        await expectHitHeightAtLeast(
          header.getByRole("button", { name: "Open navigation menu" }),
          44,
          `header menu button (${vp.width})`,
        );
      } else {
        for (const navLabel of ["Home", "Lessons", "How it works"]) {
          await expectHitHeightAtLeast(
            header.getByRole("link", { name: navLabel, exact: true }),
            44,
            `header nav ${navLabel} (${vp.width})`,
          );
        }
      }
      const heroCtas = page.locator(
        "section[aria-labelledby='hero-heading'] a[href='/login?returnTo=%2Flearn'], " +
          "section[aria-labelledby='hero-heading'] a[href='#try-a-lesson'], " +
          "section[aria-labelledby='hero-heading'] a[href='/learn'], " +
          "section[aria-labelledby='hero-heading'] a[href='/lessons']",
      );
      expect(await heroCtas.count(), `hero CTAs present (${vp.width})`).toBeGreaterThanOrEqual(1);
      for (let i = 0; i < (await heroCtas.count()); i += 1) {
        const cta = heroCtas.nth(i);
        const display = await cta.evaluate((el) => getComputedStyle(el).display);
        if (display === "inline") continue;
        const box = await cta.boundingBox();
        expect(box?.height ?? 0, `hero CTA ${i + 1} height (${vp.width})`).toBeGreaterThanOrEqual(44);
      }
      const sampleCtas = page.locator(
        "#try-a-lesson a[href='/login?returnTo=%2Flearn'], #try-a-lesson a[href='/learn'], #try-a-lesson a[href='/lessons']",
      );
      for (let i = 0; i < (await sampleCtas.count()); i += 1) {
        const cta = sampleCtas.nth(i);
        const display = await cta.evaluate((el) => getComputedStyle(el).display);
        if (display === "inline") continue;
        const box = await cta.boundingBox();
        expect(box?.height ?? 0, `sample CTA ${i + 1} height (${vp.width})`).toBeGreaterThanOrEqual(44);
      }
      const closingCtas = page.locator('section[aria-labelledby="closing-heading"] a');
      expect(await closingCtas.count(), `closing CTAs present (${vp.width})`).toBeGreaterThanOrEqual(1);
      for (let i = 0; i < (await closingCtas.count()); i += 1) {
        const box = await closingCtas.nth(i).boundingBox();
        expect(box?.height ?? 0, `closing CTA ${i + 1} height (${vp.width})`).toBeGreaterThanOrEqual(44);
      }

      await page.goto("/lessons");
      const catalogCtas = page.locator(
        "main#main-content a[href='/login?returnTo=%2Flearn'], " +
          "main#main-content a[href='/learn'], " +
          "main#main-content a[href='/#try-a-lesson']",
      );
      expect(await catalogCtas.count(), `/lessons CTAs present (${vp.width})`).toBeGreaterThanOrEqual(1);
      const firstBox = await catalogCtas.first().boundingBox();
      expect(firstBox?.height ?? 0, `/lessons primary CTA height (${vp.width})`).toBeGreaterThanOrEqual(44);
    }

    // Verify 44px hit targets for signed-in header controls at 320px, 390px, and 1440px
    for (const vp of [{ width: 320, height: 568 }, VIEWPORTS.mobile, VIEWPORTS.desktop]) {
      await signedInPage.setViewportSize(vp);
      await signedInPage.goto("/");
      const header = signedInPage.getByRole("banner");
      await expectHitHeightAtLeast(
        header.getByRole("link", { name: "Continue learning", exact: true }),
        44,
        `header Continue learning (${vp.width})`,
      );
      await expectHitHeightAtLeast(
        header.getByRole("button", { name: "Account", exact: true }),
        44,
        `header Account (${vp.width})`,
      );
    }
  });

  test("mobile nav drawer Escape focus restore and signed-in mobile header mutual exclusion & keyboard focus", async ({
    page,
    signedInPage,
  }) => {
    await page.setViewportSize(VIEWPORTS.mobile);
    await page.goto("/");
    const guestMenuBtn = page.getByRole("banner").getByRole("button", { name: "Open navigation menu" });
    await guestMenuBtn.click();
    const guestNav = page.getByRole("navigation", { name: "Navigation menu" });
    await expect(guestNav).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(guestNav).toHaveCount(0);
    await expect(guestMenuBtn).toBeFocused();

    for (const route of ["/", "/lessons"] as const) {
      await signedInPage.setViewportSize(VIEWPORTS.mobile);
      await signedInPage.goto(route);
      const banner = signedInPage.getByRole("banner");
      const navTrigger = banner.getByRole("button", { name: /navigation menu/i });
      const accountTrigger = banner.getByRole("button", { name: "Account", exact: true });
      const navDrawer = signedInPage.getByRole("navigation", { name: "Navigation menu" });
      const accountMenu = signedInPage.getByRole("menu", { name: "Account" });

      // Open Navigation menu, then open Account menu -> Navigation menu must close
      await navTrigger.click();
      await expect(navDrawer).toBeVisible();
      await accountTrigger.click();
      await expect(accountMenu).toBeVisible();
      await expect(navDrawer).toHaveCount(0);

      // Open Navigation menu while Account menu is open -> Account menu must close
      await navTrigger.click();
      await expect(navDrawer).toBeVisible();
      await expect(accountMenu).toHaveCount(0);

      // Escape closes Navigation menu and restores focus to navTrigger
      await signedInPage.keyboard.press("Escape");
      await expect(navDrawer).toHaveCount(0);
      await expect(navTrigger).toBeFocused();

      // Keyboard ArrowDown / ArrowUp / Escape on Account menu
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

  test("dark mode toggle, contrast checks, and axe WCAG 2.2 AA scan on / and /lessons", async ({
    page,
    signedInPage,
  }) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const route of ["/", "/lessons"] as const) {
        await page.goto(route);
        await expectTheme(page, scheme);
        await runAxeWcag22AA(page, `${route} (${scheme})`);
      }

      await page.goto("/");
      await expectContrastAA(page.locator("h1").first(), `Home h1 (${scheme})`);
      await expectContrastAA(
        page.locator("#try-a-lesson [data-tvm-kpi-grid]").getByText("$787,362", { exact: true }),
        `Home sample PV (${scheme})`,
      );

      await page.goto("/lessons");
      await expectContrastAA(page.locator("h1").first(), `/lessons h1 (${scheme})`);
      await expectContrastAA(page.locator("#class-1 button[aria-expanded]").first(), `/lessons Class 1 (${scheme})`);
    }

    // Signed-in dark mode toggle via Account menu updates Home and /lessons
    await signedInPage.emulateMedia({ colorScheme: "light" });
    await signedInPage.goto("/");
    await expectTheme(signedInPage, "light");
    await chooseThemeFromAccountMenu(signedInPage, "dark");
    await expectContrastAA(signedInPage.locator("h1").first(), "signed-in Home h1 (dark toggle)");
    await signedInPage.goto("/lessons");
    await expectTheme(signedInPage, "dark");
    await expectContrastAA(signedInPage.locator("h1").first(), "signed-in /lessons h1 (dark toggle)");
  });

  test("signed-in learner roundtrip: / -> Continue learning -> /learn -> Account Home -> / and lesson header stay", async ({
    signedInPage,
  }) => {
    await signedInPage.goto("/");
    await expect(signedInPage).toHaveURL((url) => url.pathname === "/");
    await expectQuietHeader(signedInPage, { signedIn: true, label: "signed-in Home" });

    await signedInPage.getByRole("banner").getByRole("link", { name: "Continue learning", exact: true }).click();
    await expect(signedInPage).toHaveURL((url) => url.pathname === "/learn");
    await expectQuietHeader(signedInPage, { signedIn: true, label: "signed-in /learn" });

    const menu = await openAccountMenu(signedInPage);
    await menu.getByRole("menuitem", { name: "Home", exact: true }).click();
    await expect(signedInPage).toHaveURL((url) => url.pathname === "/");

    await signedInPage.getByRole("banner").getByRole("link", { name: "Continue learning", exact: true }).click();
    await expect(signedInPage).toHaveURL((url) => url.pathname === "/learn");
    await signedInPage
      .locator('header[data-variant="app"]')
      .filter({ visible: true })
      .getByRole("link", { name: "Diversified home" })
      .click();
    await expect(signedInPage).toHaveURL((url) => url.pathname === "/");

    const [firstLesson] = firstLessonIds(1);
    await signedInPage.goto(lessonPath(firstLesson));
    const lessonHeader = signedInPage.locator('header[data-variant="lesson"]').filter({ visible: true });
    await expect(lessonHeader).toBeVisible();
    await expectQuietHeader(signedInPage, { signedIn: true, label: "signed-in lesson" });
    await expect(lessonHeader.getByRole("link", { name: "Lessons", exact: true })).toHaveAttribute("href", "/learn");
    await expect(lessonHeader.getByRole("link", { name: "Home", exact: true })).toHaveCount(0);
    await expect(lessonHeader.getByRole("link", { name: "How it works", exact: true })).toHaveCount(0);

    // Ensure Account menu still closes cleanly via Escape
    await openAccountMenu(signedInPage);
    await closeAccountMenu(signedInPage);
  });
});
