/**
 * Motion (port of aed6411 a11y-glass-and-motion motion gate). With prefers-reduced-motion: reduce,
 * CSS animations and transitions collapse, smooth scrolling is off on /, /curriculum,
 * /how-it-works, and lesson pages, and interactive preview updates stay calm without unexpected
 * scrolling.
 */
import { expect, resetLearner, test, type E2EFixtures } from "./fixtures";
import {
  firstTwoLessons,
  firstV1Lesson,
  openLesson,
  openStepPopover,
  stepPill,
  unlockAll,
} from "./helpers/lesson";

type Page = E2EFixtures["signedInPage"];
type Locator = ReturnType<Page["locator"]>;

const [FIRST] = firstTwoLessons();
const FIRST_V1 = firstV1Lesson();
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
  test("landing, curriculum and how-it-works motion collapses", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");

    const showcase = page.locator('[aria-label="Interactive learning story preview"]');
    await expectStill(page.locator("header.rex-glass-nav"), "landing header");
    await expectStill(
      page.getByRole("banner").getByRole("link", { name: "Start Learning", exact: true }),
      "Start Learning link",
    );
    await expectStill(showcase.getByRole("tab", { name: "Plain English", exact: true }), "hero Plain English tab");
    await expectStill(showcase.getByRole("tab", { name: "Live Models", exact: true }), "hero Live Models tab");
    await expectStill(showcase.locator('[data-playback-control="true"]'), "hero playback toggle");
    expect(await visibleAnimations(page)).toEqual([]);

    await page.goto("/curriculum");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");
    await expectStill(page.locator("header.rex-glass-nav"), "curriculum header");
    await expectStill(
      page.locator("article[data-course-slug]").first().locator("button[aria-expanded]").first(),
      "curriculum Course 1 toggle",
    );
    expect(await visibleAnimations(page)).toEqual([]);

    await page.goto("/how-it-works");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");
    await expectStill(page.locator("header.rex-glass-nav"), "how-it-works header");
    await expectStill(page.getByText("This month", { exact: true }), "clinic payment radio label");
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
    await expectStill(page.getByTestId("still-confused-btn"), "still confused button");
    await expectStill(page.getByTestId("continue-button"), "continue button");
    await expectStill(page.getByTestId("tutor-message").first(), "tutor message");

    const popover = await openStepPopover(page);
    await expectStill(popover, "step popover");
    expect(await visibleAnimations(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(popover).toBeHidden();

    await unlockAll(page);
    await openLesson(page, FIRST_V1.sessionId);
    await expectStill(page.getByTestId("check-card"), "check card");
    expect(await visibleAnimations(page)).toEqual([]);
  });
});

test.describe("no motion preference", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
  });

  test("interactive previews update immediately without scrolling the page", async ({ page }) => {
    await page.goto("/how-it-works");
    const thisMonth = page.getByRole("radio", { name: "This month" });
    const nextMonth = page.getByRole("radio", { name: "Next month" });
    await thisMonth.scrollIntoViewIfNeeded();
    const scrollY = await page.evaluate(() => window.scrollY);
    await thisMonth.check();
    await expect(page.getByText("$103,000", { exact: true })).toBeVisible();
    await expect(page.getByText("$18,000", { exact: true })).toBeVisible();
    await nextMonth.check();
    await expect(page.getByText("$83,000", { exact: true })).toBeVisible();
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrollY)).toBeLessThanOrEqual(1);

    await page.goto("/");
    const showcase = page.locator('[aria-label="Interactive learning story preview"]');
    const liveModelsTab = showcase.getByRole("tab", { name: "Live Models", exact: true });
    await liveModelsTab.scrollIntoViewIfNeeded();
    const homeScrollY = await page.evaluate(() => window.scrollY);
    await liveModelsTab.click();
    await expect(liveModelsTab).toHaveAttribute("aria-selected", "true");
    await expect(showcase.getByRole("tabpanel")).toContainText(/discount rate/i);
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - homeScrollY)).toBeLessThanOrEqual(1);
  });
});
