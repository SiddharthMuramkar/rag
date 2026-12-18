/**
 * Motion (port of aed6411 a11y-glass-and-motion motion gate). With prefers-reduced-motion: reduce,
 * CSS animations and transitions collapse, smooth scrolling is off and the landing tour holds
 * still until the visitor presses play. Without it, the tour advances on its own timer, never
 * scrolls the page, and stops for good once the visitor picks a part. Timers run on page.clock.
 */
import { expect, resetLearner, test, type E2EFixtures } from "./fixtures";
import { firstTwoLessons, openLesson, openStepPopover, stepPill } from "./helpers/lesson";

type Page = E2EFixtures["signedInPage"];
type Locator = ReturnType<Page["locator"]>;

const [FIRST] = firstTwoLessons();
const CHAPTER_MS = 6000;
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

async function selectedTab(page: Page): Promise<string> {
  const tab = page.getByTestId("hero-showcase").locator('[role="tab"][aria-selected="true"]');
  await expect(tab).toHaveCount(1);
  return (await tab.textContent()) ?? "";
}

/** Installs a paused fake clock right after the landing page loads. */
async function openLandingOnPausedClock(page: Page): Promise<void> {
  await page.clock.install();
  await page.goto("/");
  await expect(page.getByTestId("hero-showcase")).toBeVisible();
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 50);
}

test.describe("prefers-reduced-motion: reduce", () => {
  test("landing motion collapses and the tour holds still until play", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openLandingOnPausedClock(page);
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");

    const showcase = page.getByTestId("hero-showcase");
    const track = page.getByTestId("hero-showcase-stage").locator(":scope > div").first();
    const playback = showcase.locator("[data-playback-control]");
    await expectStill(track, "hero track");
    await expectStill(playback, "hero playback button");
    await expectStill(showcase.getByRole("tab").first(), "hero tab");
    await expectStill(page.locator("header.lg-glass-bar"), "landing header");
    expect(await visibleAnimations(page)).toEqual([]);

    await expect(playback).toHaveAttribute("aria-pressed", "true");
    const first = await selectedTab(page);
    await page.clock.runFor(CHAPTER_MS * 2 + 500);
    expect(await selectedTab(page)).toBe(first);

    // Pressing play is an explicit choice: the tour then runs even with reduced motion.
    await playback.click();
    await expect(playback).toHaveAttribute("aria-pressed", "false");
    await page.clock.runFor(CHAPTER_MS + 500);
    await expect.poll(() => selectedTab(page)).not.toBe(first);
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

  test("the tour advances on its timer without scrolling the page", async ({ page }) => {
    await openLandingOnPausedClock(page);
    await page.mouse.move(2, 2);
    const playback = page.getByTestId("hero-showcase").locator("[data-playback-control]");
    await expect(playback).toHaveAttribute("aria-pressed", "false");
    const track = page.getByTestId("hero-showcase-stage").locator(":scope > div").first();
    expect(await longestMotionMs(track), "hero track animates by default").toBeGreaterThan(STILL_MS);

    const first = await selectedTab(page);
    const scrollY = await page.evaluate(() => window.scrollY);
    await page.clock.runFor(CHAPTER_MS + 500);
    await expect.poll(() => selectedTab(page)).not.toBe(first);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
  });

  test("picking a part stops the tour", async ({ page }) => {
    await openLandingOnPausedClock(page);
    const showcase = page.getByTestId("hero-showcase");
    const playback = showcase.locator("[data-playback-control]");
    await expect(playback).toHaveAttribute("aria-pressed", "false");

    const third = showcase.getByRole("tab").nth(2);
    await third.click();
    await expect(third).toHaveAttribute("aria-selected", "true");
    await expect(playback).toHaveAttribute("aria-pressed", "true");
    const picked = await selectedTab(page);
    await page.mouse.move(2, 2);
    await page.locator("body").evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.clock.runFor(CHAPTER_MS * 2 + 500);
    expect(await selectedTab(page)).toBe(picked);
  });
});
