/**
 * Motion (port of aed6411 a11y-glass-and-motion motion gate). With prefers-reduced-motion: reduce,
 * CSS animations and transitions collapse, smooth scrolling is off on /, /lessons, and lesson pages,
 * and interactive sample updates stay calm without unexpected scrolling.
 */
import { expect, resetLearner, test, type E2EFixtures } from "./fixtures";
import { firstTwoLessons, openLesson, openStepPopover, stepPill } from "./helpers/lesson";

type Page = E2EFixtures["signedInPage"];
type Locator = ReturnType<Page["locator"]>;

const [FIRST] = firstTwoLessons();
/** The reduced-motion stylesheet sets 0.001ms; allow float noise, nothing a person could see. */
const STILL_MS = 0.01;

/** Longest computed animation or transition time (duration + delay) on the element, in ms. */
async function longestMotionMs(locator: Locator): Promise<number> {
  return locator.evaluate((el) => {
    const toMs = (list: string) =>
      list.split(",").map((part) => {
        const value = part.trim();
        const n = Number.parseFloat(value);
        return value.endsWith("ms") ? n : n * 1000;
      });
    const style = window.getComputedStyle(el);
    const sum = (durations: string, delays: string) => {
      const d = toMs(durations);
      const l = toMs(delays);
      return Math.max(...d.map((ms, i) => ms + Math.max(0, l[i % l.length] ?? 0)));
    };
    return Math.max(
      sum(style.transitionDuration, style.transitionDelay),
      sum(style.animationDuration, style.animationDelay),
    );
  });
}

async function expectStill(locator: Locator, label: string): Promise<void> {
  await expect(locator, label).toBeVisible();
  expect(await longestMotionMs(locator), `${label}: motion time`).toBeLessThanOrEqual(STILL_MS);
}

/** Running animations a person could see (longer than STILL_MS). */
async function visibleAnimations(page: Page): Promise<string[]> {
  return page.evaluate(
    (still) =>
      document
        .getAnimations()
        .filter((a) => a.playState === "running")
        .filter((a) => {
          const timing = a.effect?.getComputedTiming();
          return Number(timing?.duration ?? 0) > still || timing?.iterations === Infinity;
        })
        .map((a) => {
          const target = a.effect instanceof KeyframeEffect ? a.effect.target : null;
          const name = a instanceof CSSAnimation ? a.animationName : a.constructor.name;
          return `${name} on ${target?.tagName ?? "?"}.${String(target?.className ?? "").slice(0, 40)}`;
        }),
    STILL_MS,
  );
}

test.describe("prefers-reduced-motion: reduce", () => {
  test("landing and catalog motion collapses", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");

    const sample = page.locator("#try-a-lesson");
    await expectStill(page.locator("header.lg-glass-bar"), "landing header");
    await expectStill(page.getByRole("banner").getByRole("link", { name: "Sign in", exact: true }), "Sign in link");
    await expectStill(sample.getByRole("button", { name: "15%", exact: true }), "sample 15% preset");
    await expectStill(sample.getByRole("slider", { name: "Discount Rate (%)" }), "sample discount rate slider");
    await expectStill(page.locator("#faq summary").first(), "FAQ summary");
    expect(await visibleAnimations(page)).toEqual([]);

    await page.goto("/lessons");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");
    await expectStill(page.locator("header.lg-glass-bar"), "catalog header");
    await expectStill(page.locator("#class-1 button[aria-expanded]").first(), "catalog Class 1 toggle");
    expect(await visibleAnimations(page)).toEqual([]);
  });

  test("lesson motion collapses, including the step popover", async ({ signedInPage: page }) => {
    resetLearner();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openLesson(page, FIRST.sessionId);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");

    await expectStill(page.locator("header.lg-glass-bar"), "lesson header");
    await expectStill(stepPill(page), "step pill");
    await expectStill(page.getByRole("form", { name: "Ask a question" }), "composer");
    await expectStill(page.getByRole("button", { name: "I don't get this" }), "I don't get this");
    await expectStill(page.getByTestId("check-card"), "check card");
    await expectStill(page.getByTestId("tutor-message").first(), "tutor message");

    const popover = await openStepPopover(page);
    await expectStill(popover, "step popover");
    expect(await visibleAnimations(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(popover).toBeHidden();
  });
});

test.describe("no motion preference", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
  });

  test("sample presets update TimeValueLine immediately without scrolling the page", async ({ page }) => {
    await page.goto("/");
    const sample = page.locator("#try-a-lesson");
    const preset15 = sample.getByRole("button", { name: "15%", exact: true });
    await preset15.scrollIntoViewIfNeeded();
    const scrollY = await page.evaluate(() => window.scrollY);
    await preset15.click();
    await expect(sample).toContainText("$602,252");
    await sample.getByRole("button", { name: "0%", exact: true }).click();
    await expect(sample).toContainText("$1,200,000");
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrollY)).toBeLessThanOrEqual(1);
  });
});
