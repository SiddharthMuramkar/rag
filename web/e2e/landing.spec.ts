/**
 * Landing page (/): the hero tour, the class list, the FAQ, the calls to action and the claims.
 *
 * The tour advances every HERO_CHAPTER_MS without scrolling the window, and holds still while
 * hovered, focused, off-screen, paused by its own button or under reduced motion. Timers run on
 * page.clock; "playing" is read from the stage's aria-live ("off" only while it auto-advances).
 */
import { HERO_CHAPTER_MS } from "../src/components/landing/hero/useHeroAutoScroll";
import { ATTRIBUTION, COURSE, FOOTER, HERO, SHOWCASE, START_HREF } from "../src/copy/landing";
import { COURSE_TOTALS } from "../src/generated/courseOutline";
import type { CurriculumOverviewResponse } from "../src/generated/api";
import { expect, test, URLS, type E2EFixtures } from "./fixtures";
import { waitForHydration } from "./helpers/chrome";

type Page = E2EFixtures["signedInPage"];

const T0 = new Date("2026-03-02T09:00:00Z").getTime();
const CHAPTERS = 4;

const frame = (page: Page) => page.getByTestId("hero-showcase");
const stage = (page: Page) => page.getByTestId("hero-showcase-stage");
const track = (page: Page) => stage(page).locator(":scope > div").first();
const playback = (page: Page) => frame(page).locator('[data-playback-control="true"]');
const tabs = (page: Page) => frame(page).getByRole("tablist", { name: SHOWCASE.chaptersLabel }).getByRole("tab");
const heroStart = (page: Page) =>
  page.locator("section[aria-labelledby='hero-heading']").getByRole("link", { name: HERO.primaryCta, exact: true });

async function activeChapter(page: Page): Promise<number> {
  const index = await frame(page).locator('[role="tabpanel"][data-active="true"]').getAttribute("data-chapter-index");
  return Number(index);
}

/** Lets React finish work queued by a fired timer (its scheduler runs on MessageChannel tasks). */
async function settle(page: Page): Promise<void> {
  for (let round = 0; round < 3; round += 1) {
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const channel = new MessageChannel();
          channel.port1.onmessage = () => resolve();
          channel.port2.postMessage(null);
        }),
    );
  }
}

async function expectPlaying(page: Page, playing: boolean): Promise<void> {
  await expect(track(page)).toHaveAttribute("aria-live", playing ? "off" : "polite");
}

/** Runs the clock for `ms` and checks the tour stayed on `index`. */
async function expectHeld(page: Page, index: number, ms: number): Promise<void> {
  await page.clock.runFor(ms);
  await settle(page);
  expect(await activeChapter(page), `still on chapter ${index} after ${ms}ms`).toBe(index);
}

/** Runs the clock in small steps until the tour shows `index`. */
async function runUntilChapter(page: Page, index: number): Promise<void> {
  await expect
    .poll(
      async () => {
        await page.clock.runFor(500);
        return activeChapter(page);
      },
      { message: `the tour reaches chapter ${index}`, timeout: 15_000 },
    )
    .toBe(index);
  await expect(tabs(page).nth(index)).toHaveAttribute("aria-selected", "true");
}

/**
 * Opens / on a fake clock with the tour hydrated and playing, then stops wall time so only
 * runFor moves it. The tour is paused across the jump so no chapter timer fires during it.
 */
async function openPlayingTour(page: Page): Promise<void> {
  await page.clock.install({ time: T0 });
  await page.goto("/");
  await expect(playback(page)).toHaveAttribute("aria-pressed", "false");
  await playback(page).click();
  await expect(playback(page)).toHaveAttribute("aria-pressed", "true");
  await page.clock.pauseAt(T0 + 60 * 60 * 1000);
  await playback(page).click();
  await expect(playback(page)).toHaveAttribute("aria-pressed", "false");
  // Park the pointer off the tour: Chromium re-hovers whatever scrolls under a resting pointer.
  await page.mouse.move(2, 2);
  await expectPlaying(page, true);
  expect(await activeChapter(page)).toBe(0);
}

test.describe("landing hero tour", () => {
  test("advances every chapter interval without scrolling the window", async ({ page }) => {
    await openPlayingTour(page);
    const startY = await page.evaluate(() => window.scrollY);
    for (let step = 1; step <= CHAPTERS; step += 1) {
      const from = (step - 1) % CHAPTERS;
      await expectHeld(page, from, HERO_CHAPTER_MS - 1000);
      await runUntilChapter(page, step % CHAPTERS);
      const y = await page.evaluate(() => window.scrollY);
      expect(Math.abs(y - startY), "the window does not scroll as the tour advances").toBeLessThanOrEqual(1);
    }
  });

  test("pauses while hovered", async ({ page }) => {
    await openPlayingTour(page);
    await stage(page).hover();
    await expectPlaying(page, false);
    await expectHeld(page, 0, HERO_CHAPTER_MS * 2);
    await page.mouse.move(2, 2);
    await expectPlaying(page, true);
    await runUntilChapter(page, 1);
  });

  test("pauses while focus is inside it", async ({ page }) => {
    await openPlayingTour(page);
    await tabs(page).nth(2).focus();
    await expectPlaying(page, false);
    await expectHeld(page, 0, HERO_CHAPTER_MS * 2);
    await heroStart(page).focus();
    await expectPlaying(page, true);
    await runUntilChapter(page, 1);
  });

  test("pauses while scrolled off-screen", async ({ page }) => {
    await openPlayingTour(page);
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
    await expect(frame(page)).not.toBeInViewport({ ratio: 0.25 });
    await expectPlaying(page, false);
    await expectHeld(page, 0, HERO_CHAPTER_MS * 2);
    await frame(page).scrollIntoViewIfNeeded();
    await expect(frame(page)).toBeInViewport({ ratio: 0.5 });
    await expectPlaying(page, true);
    await runUntilChapter(page, 1);
  });

  test("the play/pause button stops and restarts it", async ({ page }) => {
    await openPlayingTour(page);
    await playback(page).click();
    await expect(playback(page)).toHaveAttribute("aria-pressed", "true");
    await expect(playback(page)).toHaveAccessibleName(SHOWCASE.pauseLabel);
    await expectPlaying(page, false);
    await expectHeld(page, 0, HERO_CHAPTER_MS * 3);
    await playback(page).click();
    await expect(playback(page)).toHaveAttribute("aria-pressed", "false");
    await runUntilChapter(page, 1);
  });

  test("reduced motion keeps the first chapter until the learner presses play", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.clock.install({ time: T0 });
    await page.goto("/");
    await waitForHydration(playback(page));
    await page.clock.pauseAt(T0 + 60 * 60 * 1000);
    await expect(playback(page)).toHaveAttribute("aria-pressed", "true");
    await expectPlaying(page, false);
    await expectHeld(page, 0, HERO_CHAPTER_MS * 3);
    await expect(playback(page)).toHaveAttribute("aria-pressed", "true");

    await playback(page).click();
    await expect(playback(page)).toHaveAttribute("aria-pressed", "false");
    await runUntilChapter(page, 1);
  });

  test("chapter tabs follow Arrow, Home and End keys", async ({ page }) => {
    await page.goto("/");
    await expect(playback(page)).toHaveAttribute("aria-pressed", "false");
    const all = tabs(page);
    await expect(all).toHaveCount(CHAPTERS);
    await all.first().focus();

    const steps: ReadonlyArray<readonly [string, number]> = [
      ["ArrowRight", 1],
      ["ArrowLeft", 0],
      ["ArrowLeft", 3],
      ["Home", 0],
      ["End", 3],
      ["ArrowRight", 0],
      ["ArrowRight", 1],
    ];
    for (const [key, index] of steps) {
      await page.keyboard.press(key);
      const tab = all.nth(index);
      await expect(tab, `${key} selects chapter ${index}`).toHaveAttribute("aria-selected", "true");
      await expect(tab).toBeFocused();
      await expect(tab).toHaveAttribute("tabindex", "0");
      await expect(all.and(page.locator('[aria-selected="true"]'))).toHaveCount(1);
      await expect(frame(page).locator(`[role="tabpanel"][data-chapter-index="${index}"]`)).toHaveAttribute(
        "data-active",
        "true",
      );
    }
    // Choosing a chapter by hand stops the tour so it doesn't move away from what was chosen.
    await expect(playback(page)).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("landing page content", () => {
  test("all FAQ answers open", async ({ page }) => {
    await page.goto("/");
    const items = page.locator("#faq").getByTestId("faq-item");
    await expect(items).toHaveCount(10);
    for (let index = 0; index < 10; index += 1) {
      const item = items.nth(index);
      await expect(item).not.toHaveAttribute("open");
      await item.locator("summary").click();
      await expect(item).toHaveAttribute("open", "");
      await expect(item.locator("p").first()).toBeVisible();
      await expect(item.locator("p").first()).not.toBeEmpty();
    }
  });

  test("the class list matches the course the backend serves", async ({ page, signedInPage }) => {
    const res = await signedInPage.request.get(`${URLS.signedIn}/api/bff/api/curriculum`);
    expect(res.status()).toBe(200);
    const body = (await res.json()) as CurriculumOverviewResponse;
    expect(Array.isArray(body.tracks), "curriculum has a tracks array").toBe(true);
    const classes = [...body.tracks]
      .sort((a, b) => a.track.number - b.track.number)
      .map((overview) => {
        const sessions = overview.modules.flatMap((module) => module.sessions);
        return { lessons: sessions.length, tests: sessions.filter((s) => s.session.has_test).length };
      });
    const lessons = classes.reduce((sum, c) => sum + c.lessons, 0);
    const tests = classes.reduce((sum, c) => sum + c.tests, 0);
    expect({ tracks: classes.length, lessons, tests }).toEqual({ tracks: 7, lessons: 163, tests: 136 });
    expect({ tracks: classes.length, lessons, tests }).toEqual({ ...COURSE_TOTALS });

    await page.goto("/");
    const blocks = page.locator("#course").getByTestId("course-class");
    await expect(blocks).toHaveCount(classes.length);
    await expect(page.locator("#course")).toContainText(COURSE.intro(classes.length, lessons));
    for (const [index, counts] of classes.entries()) {
      await expect(blocks.nth(index).getByTestId("course-class-counts")).toHaveText(
        COURSE.counts(counts.lessons, counts.tests),
      );
    }
  });

  test("Start learning goes to sign-in and returns to the lessons", async ({ page }) => {
    await page.goto("/");
    const starts = page.getByRole("link", { name: HERO.primaryCta, exact: true });
    await expect(starts.first()).toBeVisible();
    for (const link of await starts.all()) {
      await expect(link).toHaveAttribute("href", START_HREF);
    }
    await heroStart(page).click();
    await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("returnTo") === "/learn");
  });

  test("a signed-in visitor to / lands on the lessons", async ({ signedInPage }) => {
    await signedInPage.goto("/");
    await expect(signedInPage).toHaveURL((url) => url.pathname === "/learn");
    await expect(signedInPage.getByRole("heading", { level: 1, name: "Lessons" })).toBeVisible();
  });

  test("credits the source, says it is not investment advice, and makes no price or accuracy claims", async ({
    page,
  }) => {
    await page.goto("/");
    const footer = page.getByRole("contentinfo", { name: FOOTER.label });
    await expect(footer).toContainText(ATTRIBUTION);
    await expect(footer).toContainText(/not investment advice/i);

    // Course titles quote the source material (e.g. "risk free rate"); only our own words are checked.
    const ownWords = await page.evaluate(() => {
      const parts = [document.title, document.querySelector('meta[name="description"]')?.getAttribute("content") ?? ""];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!parent || parent.closest("script, style, noscript, template, [data-course-content]")) continue;
        parts.push(node.textContent ?? "");
      }
      return parts.join(" ").replace(/\s+/g, " ");
    });
    const banned: ReadonlyArray<readonly [string, RegExp]> = [
      ["accuracy guarantee", /\b(never|doesn't|does not|won't|can't|cannot|no)\s+hallucinat/i],
      ["accuracy guarantee", /hallucination[- ]free/i],
      ["free claim", /\bfree\b/i],
      ["price", /[$€£¥₹]\s?\d/],
      ["price", /\bper\s+(month|year|week)\b|\/\s?(mo|month|yr|year)\b/i],
    ];
    for (const [claim, pattern] of banned) {
      expect(ownWords.match(pattern)?.[0] ?? null, `landing makes a ${claim}: ${pattern}`).toBeNull();
    }
  });
});
