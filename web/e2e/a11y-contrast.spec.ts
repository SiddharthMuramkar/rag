/**
 * Runtime text contrast (port of aed6411 a11y-glass-and-motion contrast gate): key text on glass
 * must reach WCAG AA 4.5:1 in light and dark, measured from computed colors. Each background is
 * composited down the ancestor chain onto the page; gradient stops count as candidate
 * backgrounds and the worst ratio wins. Disabled controls are exempt (WCAG 1.4.3).
 */
import { expect, lessonPath, resetLearner, test, type E2EFixtures } from "./fixtures";
import {
  firstTwoLessons,
  lessonBeats,
  openAccountMenu,
  openConceptSheet,
  openLesson,
  openStepPopover,
  passStepAndContinue,
  stepPill,
} from "./helpers/lesson";

type Page = E2EFixtures["signedInPage"];
type Locator = ReturnType<Page["locator"]>;

const [FIRST, SECOND] = firstTwoLessons();
const SCHEMES = ["light", "dark"] as const;
const AA = 4.5;

interface ContrastReport {
  ratio: number;
  fg: string;
  bg: string;
}

/** Worst-case contrast of a locator's text (or its ::placeholder) against what sits behind it. */
async function measureContrast(locator: Locator, pseudo: "::placeholder" | null): Promise<ContrastReport> {
  return locator.evaluate((el, pseudoEl) => {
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
      // Group opacity fades this layer and everything painted inside it.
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

    const textColor = window.getComputedStyle(el, pseudoEl).color;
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
  }, pseudo);
}

/** Waits until no finite animation or transition is running, so colors are at rest. */
async function settle(locator: Locator): Promise<void> {
  await expect
    .poll(() =>
      locator.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (a) =>
                a.playState === "running" &&
                Number.isFinite(Number(a.effect?.getComputedTiming().endTime)),
            ).length,
      ),
    )
    .toBe(0);
}

async function expectAA(locator: Locator, label: string, pseudo: "::placeholder" | null = null) {
  await expect(locator, label).toBeVisible();
  await settle(locator);
  const report = await measureContrast(locator, pseudo);
  expect(
    report.ratio,
    `${label}: ${report.ratio}:1 < ${AA}:1 (fg ${report.fg} on ${report.bg})`,
  ).toBeGreaterThanOrEqual(AA);
}

for (const scheme of SCHEMES) {
  test(`lesson text reaches 4.5:1 (${scheme})`, async ({ signedInPage: page }) => {
    resetLearner();
    await page.emulateMedia({ colorScheme: scheme });
    await openLesson(page, FIRST.sessionId);
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    const header = page.locator("header.lg-glass-bar");

    await expectAA(header.getByRole("link", { name: "Lessons" }), `header back link (${scheme})`);
    await expectAA(header.locator("[data-course-content]").first(), `header title (${scheme})`);
    await expectAA(stepPill(page), `step pill (${scheme})`);
    const tutor = page.getByTestId("tutor-message").first();
    await expectAA(tutor.locator("p").first(), `tutor message (${scheme})`);
    await expectAA(page.getByTestId("term-chip").first(), `term chip (${scheme})`);
    await expectAA(page.getByRole("button", { name: "I don't get this" }), `I don't get this (${scheme})`);
    const input = page.getByRole("textbox", { name: "Ask a question" });
    await expectAA(input, `composer placeholder (${scheme})`, "::placeholder");

    await passStepAndContinue(page, FIRST.sessionId, 0);
    const popover = await openStepPopover(page);
    const reachable = popover.locator("button[data-step-status]:not([disabled])");
    for (let i = 0; i < (await reachable.count()); i += 1) {
      await expectAA(reachable.nth(i).locator("span[data-course-content]"), `step row ${i + 1} (${scheme})`);
    }
    await page.keyboard.press("Escape");

    const menu = await openAccountMenu(page);
    const items = menu.locator('[role^="menuitem"]:not([aria-disabled="true"])');
    for (let i = 0; i < (await items.count()); i += 1) {
      await expectAA(items.nth(i), `Account menu item ${i + 1} (${scheme})`);
    }
    await page.keyboard.press("Escape");

    const [, sheet] = await openConceptSheet(page);
    await expect(page.getByTestId("concept-mastery")).toBeVisible();
    await expectAA(sheet.locator("h2, h3").first(), `concept sheet title (${scheme})`);
    await expectAA(sheet.locator("p").first(), `concept sheet body (${scheme})`);
    await page.keyboard.press("Escape");
  });

  test(`Check, Continue and the locked-lesson card reach 4.5:1 (${scheme})`, async ({
    signedInPage: page,
    signedInDiagnostics,
  }) => {
    resetLearner();
    await page.emulateMedia({ colorScheme: scheme });
    await openLesson(page, FIRST.sessionId);
    const idea = lessonBeats(FIRST.sessionId)[0]?.expectedIdea;
    if (!idea) throw new Error(`${FIRST.sessionId} step 1 has no check answer`);
    const card = page.getByTestId("check-card");
    const answer = card.getByRole("textbox", { name: "Your answer" });
    await answer.fill(idea);
    await expectAA(answer, `check answer text (${scheme})`);
    const check = card.getByRole("button", { name: "Check", exact: true });
    await expect(check).toBeEnabled();
    await expectAA(check, `Check button (${scheme})`);
    await check.click();
    const next = page.getByTestId("continue-button");
    await expect(next).toBeEnabled();
    await expectAA(next, `Continue (${scheme})`);

    signedInDiagnostics.allowResponse(
      (res) => res.status() === 403 && res.url().includes(encodeURIComponent(SECOND.sessionId)),
    );
    await page.goto(lessonPath(SECOND.sessionId));
    const locked = page.getByTestId("locked-lesson");
    await expectAA(locked.getByRole("heading"), `locked heading (${scheme})`);
    await expectAA(locked.getByRole("link", { name: "Go to that lesson" }), `locked link (${scheme})`);
    expect(signedInDiagnostics.consoleErrors.filter((line) => !/status of 403/.test(line))).toEqual([]);
    signedInDiagnostics.clear();
  });

  test(`landing text reaches 4.5:1 (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);

    const banner = page.getByRole("banner");
    await expectAA(banner.getByRole("link", { name: "Home", exact: true }), `header Home (${scheme})`);
    await expectAA(banner.getByRole("link", { name: "Lessons", exact: true }), `header Lessons (${scheme})`);
    await expectAA(banner.getByRole("link", { name: "How it works", exact: true }), `header How it works (${scheme})`);
    await expectAA(banner.getByRole("link", { name: "Sign in", exact: true }), `Sign in (${scheme})`);

    await expectAA(page.locator("h1").first(), `landing heading (${scheme})`);
    const heroLinks = page.locator("section[aria-labelledby='hero-heading'] a");
    for (let i = 0; i < (await heroLinks.count()); i += 1) {
      await expectAA(heroLinks.nth(i), `hero CTA ${i + 1} (${scheme})`);
    }

    const sample = page.locator("#try-a-lesson");
    await expect(sample).toBeVisible();
    await expectAA(sample.getByRole("button", { name: /Drops below/i }), `sample prediction (${scheme})`);
    await expectAA(sample.getByRole("button", { name: "8.5%", exact: true }), `sample preset 8.5% (${scheme})`);
    await expectAA(sample.getByRole("button", { name: "15%", exact: true }), `sample preset 15% (${scheme})`);
    await expectAA(
      sample.locator("[data-tvm-kpi-grid]").getByText("$787,362", { exact: true }),
      `sample PV KPI (${scheme})`,
    );
    await expectAA(sample.getByText(/Sample tutor/i).first(), `sample tutor heading (${scheme})`);
  });

  test(`catalog (/lessons) text reaches 4.5:1 (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/lessons");
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);

    await expectAA(page.locator("h1").first(), `catalog heading (${scheme})`);
    await expectAA(
      page.getByRole("banner").getByRole("link", { name: "Lessons", exact: true }),
      `catalog header Lessons (${scheme})`,
    );
    await expectAA(page.locator('a[href="#class-1"]').first(), `catalog jump link (${scheme})`);
    await expectAA(page.locator("#class-1 button[aria-expanded]").first(), `Class 1 toggle (${scheme})`);
    await expectAA(page.locator("#class-1 ol li").first(), `Class 1 first lesson (${scheme})`);
  });
}
