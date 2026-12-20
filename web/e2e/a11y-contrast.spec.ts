/**
 * Runtime text contrast (port of aed6411 a11y-glass-and-motion contrast gate): key text on glass
 * must reach WCAG AA 4.5:1 in light and dark, measured from computed colors. Each background is
 * composited down the ancestor chain onto the page; gradient stops count as candidate
 * backgrounds and the worst ratio wins. Disabled controls are exempt (WCAG 1.4.3).
 */
import { expect, lessonPath, resetLearner, test, type E2EFixtures } from "./fixtures";
import {
  firstTwoLessons,
  firstV1Lesson,
  lessonBeats,
  openAccountMenu,
  openConceptSheet,
  openLesson,
  openStepPopover,
  passStepAndContinue,
  stepPill,
  unlockAll,
} from "./helpers/lesson";

type Page = E2EFixtures["signedInPage"];
type Locator = ReturnType<Page["locator"]>;

const [FIRST, SECOND] = firstTwoLessons();
const FIRST_V1 = firstV1Lesson();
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

    await expectAA(header.getByRole("link", { name: "Back to Lessons" }), `header back link (${scheme})`);
    await expectAA(header.locator("[data-course-content]").first(), `header title (${scheme})`);
    await expectAA(stepPill(page), `step pill (${scheme})`);
    const tutor = page.getByTestId("tutor-message").first();
    await expectAA(tutor.locator("p").first(), `tutor message (${scheme})`);
    await expectAA(page.getByTestId("term-chip").first(), `term chip (${scheme})`);
    await expectAA(page.getByTestId("still-confused-btn"), `still confused button (${scheme})`);
    const input = page.getByRole("textbox", { name: "Ask a question" });
    await expectAA(input, `composer placeholder (${scheme})`, "::placeholder");

    await passStepAndContinue(page, FIRST.sessionId, 0);
    const popover = await openStepPopover(page);
    const reachable = popover.locator("button[data-step-status]:not([disabled])");
    for (let i = 0; i < (await reachable.count()); i += 1) {
      await expectAA(reachable.nth(i).locator("span[data-course-content]"), `step row ${i + 1} (${scheme})`);
    }
    await page.keyboard.press("Escape");

    await page.locator("#lesson-breadcrumb-trigger").click();
    const syllabus = page.getByRole("dialog", { name: "Course syllabus" });
    await expect(syllabus).toBeVisible();
    await expectAA(syllabus.getByRole("heading", { name: "Syllabus" }), `syllabus heading (${scheme})`);
    await expectAA(syllabus.getByRole("button", { name: "This course" }), `syllabus tab (${scheme})`);
    await page.keyboard.press("Escape");
    await expect(syllabus).toHaveCount(0);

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
    const v2Next = page.getByTestId("continue-button");
    await expect(v2Next).toBeEnabled();
    await expectAA(v2Next, `v2 Continue (${scheme})`);

    signedInDiagnostics.allowResponse(
      (res) => res.status() === 403 && res.url().includes(encodeURIComponent(SECOND.sessionId)),
    );
    await page.goto(lessonPath(SECOND.sessionId));
    const locked = page.getByTestId("locked-lesson");
    await expectAA(locked.getByRole("heading"), `locked heading (${scheme})`);
    await expectAA(locked.getByRole("link", { name: "Go to that lesson" }), `locked link (${scheme})`);
    expect(signedInDiagnostics.consoleErrors.filter((line) => !/status of 403/.test(line))).toEqual([]);
    signedInDiagnostics.clear();

    await unlockAll(page);
    await openLesson(page, FIRST_V1.sessionId);
    const idea = lessonBeats(FIRST_V1.sessionId)[0]?.expectedIdea;
    if (!idea) throw new Error(`${FIRST_V1.sessionId} step 1 has no check answer`);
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
  });

  test(`landing text reaches 4.5:1 (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);

    const banner = page.getByRole("banner");
    await expectAA(banner.getByRole("link", { name: "Curriculum", exact: true }), `header Curriculum (${scheme})`);
    await expectAA(banner.getByRole("link", { name: "How It Works", exact: true }), `header How It Works (${scheme})`);
    await expectAA(
      banner.getByRole("link", { name: "Start Learning", exact: true }),
      `header Start Learning (${scheme})`,
    );

    await expectAA(page.locator("h1").first(), `landing heading (${scheme})`);
    const heroLinks = page.locator('section[aria-label="Diversified overview"] a');
    for (let i = 0; i < (await heroLinks.count()); i += 1) {
      await expectAA(heroLinks.nth(i), `hero link ${i + 1} (${scheme})`);
    }

    const showcase = page.locator('[aria-label="Interactive learning story preview"]');
    await expect(showcase).toBeVisible();
    for (const tabLabel of ["Plain English", "Live Models", "Simpler View", "Practice Check"]) {
      await expectAA(showcase.getByRole("tab", { name: tabLabel, exact: true }), `hero tab ${tabLabel} (${scheme})`);
    }
    await expectAA(showcase.getByRole("tabpanel").locator("h2, h3, p").first(), `hero tabpanel text (${scheme})`);
  });

  test(`curriculum (/curriculum) text reaches 4.5:1 (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/curriculum");
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);

    await expectAA(page.locator("h1").first(), `curriculum heading (${scheme})`);
    await expectAA(
      page.getByRole("banner").getByRole("link", { name: "Curriculum", exact: true }),
      `curriculum header Curriculum (${scheme})`,
    );
    await expectAA(
      page.getByRole("searchbox", { name: "Search courses and lesson topics" }),
      `curriculum search placeholder (${scheme})`,
      "::placeholder",
    );
    await expectAA(
      page.getByRole("button", { name: /All \d+ Courses/ }),
      `curriculum track filter (${scheme})`,
    );

    const firstCourse = page.locator("article[data-course-slug]").first();
    await expectAA(firstCourse.locator("h3").first(), `first course title (${scheme})`);
    await expectAA(firstCourse.locator("button[aria-expanded]").first(), `first course toggle (${scheme})`);
    await expectAA(firstCourse.locator("ol li a, ol li span").first(), `first course lesson item (${scheme})`);
  });

  test(`how-it-works (/how-it-works) text reaches 4.5:1 (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/how-it-works");
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);

    await expectAA(page.locator("h1").first(), `how-it-works heading (${scheme})`);
    await expectAA(
      page.getByRole("banner").getByRole("link", { name: "How It Works", exact: true }),
      `how-it-works header link (${scheme})`,
    );
    await expectAA(page.getByText("Next month", { exact: true }), `clinic radio Next month (${scheme})`);
    await expectAA(page.getByText("This month", { exact: true }), `clinic radio This month (${scheme})`);
    await expectAA(page.getByText("$83,000", { exact: true }), `clinic bank cash readout (${scheme})`);
    await expectAA(
      page.getByRole("link", { name: "Open the valuation workbench" }),
      `valuation workbench CTA (${scheme})`,
    );
  });

  test(`valuation workbench (/learn/beta) text reaches 4.5:1 (${scheme})`, async ({ signedInPage: page }) => {
    resetLearner();
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/learn/beta");
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);

    const header = page.locator("header.lg-glass-bar");
    await expectAA(header.getByRole("link", { name: "Back to Lessons" }), `valuator back link (${scheme})`);
    await expectAA(
      header.getByRole("button", { name: "Full workbook model" }),
      `valuator mode switch (${scheme})`,
    );
    await expectAA(page.getByRole("heading", { level: 1, name: "Value a business" }), `valuator h1 (${scheme})`);
    await expectAA(page.getByRole("button", { name: "Sample clinic" }), `Sample clinic toggle (${scheme})`);
    await expectAA(
      page.locator('ol[aria-label="Valuation steps"]').getByRole("button", { name: "Read the accounts" }),
      `active valuation step (${scheme})`,
    );
  });
}
