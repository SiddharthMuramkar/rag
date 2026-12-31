/**
 * What every lesson page promises, whatever its picture: nothing axe can fault, contrast included; plain words around
 * the lesson; targets a thumb can hit; no scrolling sideways; and stillness for people who ask for less motion.
 */
import { PLAYER } from "../src/copy/player";
import {
  STEPS,
  answerStep,
  assertNoHorizontalOverflow,
  expect,
  expectWrapUp,
  goOn,
  lessonFile,
  lessonPath,
  lessonWords,
  openLesson,
  orderedLessons,
  resetLearner,
  test,
  unlockAll,
  type E2EFixtures,
} from "./fixtures";
import { expectAxeClean } from "./helpers/axe";
import { closeAccountMenu, expectNoJargon, expectQuietHeader, openAccountMenu } from "./helpers/chrome";
import { expectEasyToTap } from "./helpers/taps";

type Page = E2EFixtures["signedInPage"];

const FIRST_OF_EACH_COURSE = orderedLessons().filter((lesson, at, all) => at === 0 || lesson.trackId !== all[at - 1].trackId);
const LOOKS = [
  { name: "phone, light", viewport: { width: 390, height: 844 }, colorScheme: "light" },
  { name: "laptop, dark", viewport: { width: 1280, height: 800 }, colorScheme: "dark" },
  { name: "small phone, dark", viewport: { width: 340, height: 740 }, colorScheme: "dark" },
  { name: "laptop, light", viewport: { width: 1280, height: 800 }, colorScheme: "light" },
] as const;

/** Everything that is moving right now, after the page has had a moment to settle. */
async function moving(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === "running" && Number(a.effect?.getComputedTiming().duration ?? 0) > 1)
      .map((a) => (a instanceof CSSAnimation ? a.animationName : a.constructor.name)),
  );
}

async function check(page: Page, label: string): Promise<void> {
  await assertNoHorizontalOverflow(page, label);
  await expectNoJargon(page, label, ["beat", "turn-n"]); // everyday words in a lesson: beating the market, turning 90
  await expectEasyToTap(page, label);
  await expectAxeClean(page, label);
}

test.beforeEach(async ({ signedInPage: page }) => {
  resetLearner();
  await unlockAll(page);
  await page.emulateMedia({ reducedMotion: "reduce" }); // so nothing is measured halfway through a movement
});

for (const [at, lesson] of FIRST_OF_EACH_COURSE.entries()) {
  const look = LOOKS[at % LOOKS.length];
  test(`course ${lesson.trackNumber} opens with a lesson anyone can use (${look.name})`, async ({ signedInPage: page }) => {
    await page.setViewportSize(look.viewport);
    await page.emulateMedia({ colorScheme: look.colorScheme, reducedMotion: "reduce" });
    await openLesson(page, lesson.sessionId);
    await expect(page.locator("html")).toHaveAttribute("data-theme", look.colorScheme);
    await expectQuietHeader(page, { signedIn: true, label: lesson.sessionId });
    for (const step of STEPS) {
      const label = `${lesson.sessionId} step ${step} (${look.name})`;
      await check(page, label);
      await answerStep(page, lesson.sessionId, step, "wrong");
      await answerStep(page, lesson.sessionId, step);
      await check(page, `${label}, answered`);
      await goOn(page);
    }
    await expectWrapUp(page);
    await check(page, `${lesson.sessionId} summed up (${look.name})`);
  });
}

test("a talk with the tutor and the Account menu keep the same promises", async ({ signedInPage: page }) => {
  await page.setViewportSize(LOOKS[0].viewport);
  await openLesson(page, FIRST_OF_EACH_COURSE[0].sessionId);
  await page.getByRole("button", { name: PLAYER.simpler, exact: true }).click();
  await expect(page.getByRole("region", { name: "Conversation with the tutor" })).toBeVisible();
  await check(page, "a talk with the tutor");
  await openAccountMenu(page);
  await expectNoJargon(page, "a lesson with the Account menu open");
  await closeAccountMenu(page);
});

test("nothing moves by itself for people who ask for less motion", async ({ signedInPage: page }) => {
  const [first] = FIRST_OF_EACH_COURSE;
  await openLesson(page, first.sessionId);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");
  for (const step of STEPS) {
    await answerStep(page, first.sessionId, step);
    expect(await moving(page), `step ${step}`).toEqual([]);
    await goOn(page);
  }
  await expect(lessonWords(page)).toBeVisible();
  expect(await moving(page), "the last page").toEqual([]);
});

test("widgets remain visible in Windows high contrast mode (forced-colors: active)", async ({ signedInPage: page }) => {
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
  for (const [lessonId, step] of [
    ["1_00_preview", 1],
    ["1_00_preview", 3],
    ["1_01_financial_statements_overview", 1],
    ["6_17_intro_growth_investing", 2],
    ["6_17_intro_growth_investing", 3],
  ] as const) {
    await page.goto(`${lessonPath(lessonId)}?step=${step}`);
    await expect(page.locator(".scene .sc-zoom")).toBeVisible();
    const audit = await page.evaluate(() => {
      const scene = document.querySelector(".scene")!;
      const sceneBorder = parseFloat(getComputedStyle(scene).borderTopWidth);
      const blocks = [...scene.querySelectorAll(".sc-block")].map((el) => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return { border: parseFloat(s.borderTopWidth), w: r.width, h: r.height };
      });
      const lines = [...scene.querySelectorAll("path.sc-line")].map((el) => {
        const s = getComputedStyle(el);
        return { stroke: s.stroke, width: parseFloat(s.strokeWidth) };
      });
      const pills = [...scene.querySelectorAll(".sc-pill")].map((el) => parseFloat(getComputedStyle(el).borderTopWidth));
      const buttons = [...scene.querySelectorAll("button")].map((el) => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return { visible: r.width > 0 && r.height > 0, border: parseFloat(s.borderTopWidth) };
      });
      return { sceneBorder, blocks, lines, pills, buttons };
    });
    expect(audit.sceneBorder, `${lessonId} step ${step} .scene border`).toBeGreaterThanOrEqual(1);
    for (const block of audit.blocks) {
      expect(block.border, `${lessonId} step ${step} .sc-block border`).toBeGreaterThanOrEqual(1);
      expect(block.w * block.h, `${lessonId} step ${step} .sc-block area`).toBeGreaterThan(0);
    }
    for (const line of audit.lines) {
      expect(line.stroke, `${lessonId} step ${step} path.sc-line stroke`).not.toBe("none");
      expect(line.width, `${lessonId} step ${step} path.sc-line width`).toBeGreaterThan(0);
    }
    for (const pillBorder of audit.pills) {
      expect(pillBorder, `${lessonId} step ${step} .sc-pill border`).toBeGreaterThanOrEqual(1);
    }
    for (const button of audit.buttons) {
      expect(button.visible, `${lessonId} step ${step} button visible`).toBe(true);
    }
  }
});

test("widgets meet screen-reader, dashed-line, sort-focus, translation, and BiDi promises", async ({ signedInPage: page }) => {
  // Slider aria-valuetext with units + settled takeaway live region + BiDi in tutor thread.
  await page.goto(lessonPath("1_00_preview"));
  const slider = page.locator('.scene input[type="range"]');
  await expect(slider).toHaveAttribute("aria-valuetext", "$30,000");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  const movedValue = await slider.getAttribute("aria-valuetext");
  expect(movedValue).toMatch(/^\$[\d,]+$/);
  expect(movedValue).not.toBe("$30,000");
  const live = page.locator('.scene [aria-live="polite"]');
  await expect(live).toHaveText(await page.locator(".scene-say").innerText());

  const input = page.getByLabel(PLAYER.ask);
  expect(await input.evaluate((el) => getComputedStyle(el).unicodeBidi)).toBe("plaintext");
  await input.fill("ما هو ROE في finance؟");
  await page.getByRole("button", { name: PLAYER.send, exact: true }).click();
  const mine = page.locator(".pl-mine").first();
  await expect(mine).toBeVisible();
  await expect(page.locator('[data-testid="tutor-message"] p').first()).toBeVisible();
  await expect(mine).toHaveCSS("unicode-bidi", "plaintext");
  await expect(mine.locator(".sr-only")).toHaveCSS("unicode-bidi", "isolate");
  await expect(page.locator(".pl-tutor p").first()).toHaveCSS("unicode-bidi", "plaintext");

  // Gauge name-before-amount + multi-line Curve & Hill dashed strokes + translate="no" on axis numbers.
  await page.goto(`${lessonPath("6_17_intro_growth_investing")}?step=1`);
  await expect(page.locator(".scene .sc-zoom")).toBeVisible();
  const gaugeText = await page.locator(".sc-reading").innerText();
  const gaugeDom = await page.locator(".sc-reading").textContent();
  expect(gaugeText.length).toBeGreaterThan(0);
  const valueText = (await page.locator(".sc-reading .sc-value").textContent()) ?? "";
  expect(gaugeDom!.indexOf(valueText)).toBeGreaterThan(0);

  for (const step of [2, 3] as const) {
    await page.goto(`${lessonPath("6_17_intro_growth_investing")}?step=${step}`);
    await expect(page.locator(".scene .sc-zoom")).toBeVisible();
    await expect(page.locator(".scene path.sc-line").first()).toBeVisible();
    const strokes = await page.locator(".scene path.sc-line").evaluateAll((els) => els.map((el) => el.getAttribute("stroke-dasharray")));
    expect(strokes.length, `6_17 step ${step} line count`).toBeGreaterThanOrEqual(2);
    expect(strokes.some((d) => !d), `6_17 step ${step} has a solid line`).toBe(true);
    expect(strokes.some((d) => Boolean(d)), `6_17 step ${step} has a dashed line`).toBe(true);
    const untranslatedTicks = await page.locator(".scene .sc-tick").evaluateAll((els) => els.filter((el) => !el.closest('[translate="no"]')).length);
    expect(untranslatedTicks, `6_17 step ${step} axis ticks inside translate="no"`).toBe(0);
  }

  // Sort picture on a narrow phone: hint stays after placing a card and focus moves to Next card then the next card.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${lessonPath("1_00_preview")}?step=3`);
  await expect(page.locator(".scene .sc-zoom")).toBeVisible();
  const sortView = lessonFile("1_00_preview").steps[2].scene.view;
  if (sortView.kind !== "sort") throw new Error("Expected sort view on 1_00_preview step 3");
  const firstBucketIdx = sortView.buckets.findIndex((b) => b.id === sortView.cards[0].bucket);
  const firstBucket = page.locator(".sc-places > button").nth(firstBucketIdx);
  await firstBucket.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".sc-next")).toBeFocused();
  await expect(firstBucket.locator("small")).toBeVisible();
  await page.keyboard.press("Enter");
  const nextCard = page.locator(".sc-sort-card > b");
  await expect(nextCard).toBeFocused();
  await expect(nextCard).toContainText(sortView.cards[1].text);
});

test("pilot lesson 4_13 FormulaCard passes axe and reflow at 320x568, 390x844, and 1280x800", async ({ signedInPage: page }) => {
  for (const [label, viewport, colorScheme] of [
    ["320x568 light", { width: 320, height: 568 }, "light"],
    ["390x844 dark", { width: 390, height: 844 }, "dark"],
    ["1280x800 light", { width: 1280, height: 800 }, "light"],
  ] as const) {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto(`${lessonPath("session.4_13_hurdle_rates_weights_and_wacc")}?step=2`);
    await expect(page.getByTestId("formula-card")).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    await check(page, `4_13 step 2 FormulaCard (${label})`);
  }
});

test("lesson pages hold up under WCAG 1.4.12 wide text spacing without clipping or horizontal overflow", async ({ signedInPage: page }) => {
  const spacingCss = `
    * { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
    p { margin-bottom: 2em !important; }
  `;
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }] as const) {
    await page.setViewportSize(viewport);
    for (const [lessonId, step] of [["1_00_preview", 1], ["1_03_balance_sheets", 1], ["6_17_intro_growth_investing", 1]] as const) {
      await page.goto(`${lessonPath(lessonId)}?step=${step}`);
      await page.addStyleTag({ content: spacingCss });
      const label = `${lessonId} step ${step} (${viewport.width}px wide spacing)`;
      await assertNoHorizontalOverflow(page, label);
      const clipped = await page.evaluate(() => {
        const bad: string[] = [];
        const scene = document.querySelector(".scene");
        const foot = document.querySelector(".scene-foot");
        if (scene && foot) {
          const s = scene.getBoundingClientRect();
          const f = foot.getBoundingClientRect();
          if (f.bottom > s.bottom + 2) bad.push(`scene-foot cut off by ${Math.round(f.bottom - s.bottom)}px`);
        }
        for (const el of document.querySelectorAll<HTMLElement>(".pl-title, .pl-text p, .pl-choice, .scene-title, .scene-say, .scene-task, .pl-chip, .pl-go")) {
          if (!el.checkVisibility()) continue;
          if (el.scrollWidth > el.clientWidth + 2) {
            bad.push(`${el.className || el.tagName} horizontal clip (${el.scrollWidth} > ${el.clientWidth})`);
          }
        }
        return bad;
      });
      expect(clipped, label).toEqual([]);
    }
  }
});
