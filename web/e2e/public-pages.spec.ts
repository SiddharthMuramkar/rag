/**
 * The public pages (/, /curriculum, /login, /privacy, /terms) for a visitor and for a learner: the step
 * anyone can try, the way in, the lesson list, the old addresses, and what we promise about size, contrast,
 * touch targets, motion and nothing moving while a page loads.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { COURSE_QUESTIONS } from "../src/copy/courses";
import { ATTRIBUTION, COURSES_PAGE, DISCLAIMER, HOME, SITE } from "../src/copy/landing";
import { COURSE_CATALOG } from "../src/lib/curriculum/courseCatalog";
import { FIRST_LESSON_HREF } from "../src/lib/links";
import { assertNoHorizontalOverflow, expect, test, URLS, type E2EFixtures } from "./fixtures";
import { expectAxeClean } from "./helpers/axe";
import { ACCOUNT_MENU_LABEL, openAccountMenu } from "./helpers/chrome";
import { assertHeaderLayout, chooseThemeFromAccountMenu, expectTheme, fontsSettled } from "./helpers/layout";
import { expectEasyToTap } from "./helpers/taps";

type Page = E2EFixtures["signedInPage"];

/** The step on the home page, as it was published. */
const TRIED = (JSON.parse(readFileSync(join(__dirname, "../src/generated/lessons/1_01_financial_statements_overview.json"), "utf8")) as { steps: Array<{ question: { choices: Array<{ text: string; reply: string; correct: boolean }> } }> }).steps[0];

const PAGES = ["/", "/curriculum", "/login", "/privacy", "/terms"] as const;
const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1280, height: 800 };

const path = (page: Page) => new URL(page.url()).pathname;
/** The picture the visitor plays with. The page shows a second one further down. */
const firstPicture = (page: Page) => page.getByRole("figure").first();

test.describe("trying a step before signing in", () => {
  test("the picture answers a switch and the question answers every pick, without telling anyone", async ({ page }) => {
    const told: string[] = [];
    page.on("request", (req) => {
      const to = new URL(req.url());
      if (to.origin !== URLS.web || to.pathname.startsWith("/api/")) told.push(req.url());
    });
    await page.setViewportSize(LAPTOP);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: HOME.title.join(" ") })).toBeVisible();
    await expect(firstPicture(page).locator(".scene-canvas"), "a laptop shows the drawing without scrolling").toBeInViewport({ ratio: 1 });

    const said = firstPicture(page).locator("figcaption");
    const before = await said.innerText();
    await firstPicture(page).getByRole("switch").focus();
    await page.keyboard.press("Space");
    await expect(said, "the picture says something new").not.toHaveText(before);

    const question = page.getByRole("region", { name: "Question" });
    const [wrong, right] = [false, true].map((correct) => TRIED.question.choices.find((c) => c.correct === correct)!);
    for (const choice of [wrong, right]) {
      const answer = question.getByRole("button").filter({ hasText: choice.text });
      await answer.click();
      await expect(answer).toContainText(choice.reply);
    }
    expect(told, "our own server, YouTube, or anyone else").toEqual([]);
  });

  test("Start lesson 1 goes through sign-in and lands on lesson 1", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("main").getByRole("link", { name: SITE.start }).first().click();
    await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("returnTo") === FIRST_LESSON_HREF);
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await expect(page).toHaveURL((url) => url.pathname === FIRST_LESSON_HREF);
  });
});

test("someone signed in gets their menu and the way back to their lessons", async ({ signedInPage: page }) => {
  for (const viewport of [PHONE, LAPTOP]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const menu = await openAccountMenu(page);
    await expect(menu.getByRole("menuitem", { name: SITE.yourLessons })).toHaveAttribute("href", "/learn");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("link", { name: "Sign in" })).toHaveCount(0);
  }
  await page.getByRole("main").getByRole("link", { name: SITE.back }).first().click();
  await expect(page).toHaveURL((url) => url.pathname === "/learn");
});

test.describe("finding a lesson", () => {
  test("each course on the home page leads to its own lessons", async ({ page }) => {
    for (const course of [COURSE_CATALOG[0], COURSE_CATALOG[4], COURSE_CATALOG[6]]) {
      await page.goto("/");
      await page.getByRole("link", { name: new RegExp(`${course.title} ${course.lessonCount} lessons$`) }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/curriculum" && url.hash === `#${course.slug}`);
      await expect(page.getByRole("heading", { level: 2, name: COURSE_QUESTIONS[course.slug] })).toBeInViewport();
    }
  });

  test("the list names all 163 lessons, and one opens to its three steps with the keyboard", async ({ page }) => {
    await page.goto("/curriculum");
    await expect(page.locator(".all-list > li")).toHaveCount(163);
    const lesson = page.locator("details").first();
    await lesson.locator("summary").focus();
    await page.keyboard.press("Enter");
    await expect(lesson.getByRole("listitem")).toHaveCount(3);
    await lesson.getByRole("link", { name: COURSES_PAGE.open }).click();
    await expect(page).toHaveURL((url) => url.pathname === FIRST_LESSON_HREF);
  });

  test("old addresses still lead somewhere useful", async ({ page }) => {
    for (const old of ["/how-it-works", "/widgets"]) {
      await page.goto(old);
      await expect(page).toHaveURL((url) => url.pathname === "/" && url.hash === "#how-it-works");
      await expect(page.locator("#how-it-works").getByRole("figure")).toBeInViewport();
    }
    await page.goto("/lessons");
    await expect(page).toHaveURL((url) => url.pathname === "/curriculum");
  });
});

test.describe("what every public page promises", () => {
  test("it fits every screen, and the home page stays short on a phone", async ({ page }) => {
    for (const width of [320, 360, 390, 768, 1024, 1100, 1440]) {
      await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
      for (const route of PAGES) {
        await page.goto(route);
        await fontsSettled(page);
        await assertNoHorizontalOverflow(page, `${route} at ${width}px`);
        await assertHeaderLayout(page, `${route} at ${width}px`);
        if (route === "/" && width === 390) expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(6000);
      }
    }
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`it passes axe, contrast included (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      for (const route of PAGES) {
        await page.goto(route);
        await expectTheme(page, scheme);
        await expectAxeClean(page, `${route} (${scheme})`);
      }
    });
  }

  test("everything you can press is big enough for a finger", async ({ page, signedInPage }) => {
    for (const viewport of [PHONE, LAPTOP]) {
      await page.setViewportSize(viewport);
      for (const route of PAGES) {
        await page.goto(route);
        await expectEasyToTap(page, `${route} at ${viewport.width}px`);
      }
    }
    await signedInPage.setViewportSize(PHONE);
    await signedInPage.goto("/");
    await expect(signedInPage.getByRole("button", { name: ACCOUNT_MENU_LABEL })).toBeVisible();
    await expectEasyToTap(signedInPage, "the home page, signed in");
  });

  test("nothing moves while it loads, or when sign-in answers", async ({ page, signedInPage }) => {
    for (const who of [page, signedInPage]) {
      await who.addInitScript(() => {
        const total = window as unknown as { moved: number };
        total.moved = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as Array<PerformanceEntry & { value: number }>) total.moved += entry.value;
        }).observe({ type: "layout-shift", buffered: true });
      });
      for (const viewport of [PHONE, LAPTOP]) {
        await who.setViewportSize(viewport);
        for (const route of ["/", "/curriculum"]) {
          await who.goto(route, { waitUntil: "networkidle" });
          expect(await who.evaluate(() => (window as unknown as { moved: number }).moved), `${route} at ${viewport.width}px`).toBeLessThan(0.005);
        }
      }
    }
  });

  test("it stays still for people who ask for less motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const route of PAGES) {
      await page.goto(route);
      expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length), route).toBe(0);
    }
  });

  test("it says what it is based on, and makes no claim about price", async ({ page }) => {
    for (const route of ["/", "/curriculum", "/privacy"]) {
      await page.goto(route);
      await expect(page.getByRole("contentinfo")).toContainText(DISCLAIMER);
      await expect(page.getByRole("contentinfo")).toContainText(ATTRIBUTION);
      const ourWords = await page.evaluate(() => {
        const copy = document.body.cloneNode(true) as HTMLElement;
        // Lessons have titles like "Valuing and Pricing Mature Firms".
        copy.querySelectorAll("[data-course-content], script").forEach((el) => el.remove());
        return copy.textContent;
      });
      expect(ourWords, route).not.toMatch(/\bfree\b|pricing|subscri|per month|\/mo\b/i);
    }
  });
});

test("a learner's light or dark choice follows them across the public pages", async ({ signedInPage: page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await chooseThemeFromAccountMenu(page, "dark");
  await page.goto("/curriculum");
  await expectTheme(page, "dark");
  expect(path(page)).toBe("/curriculum");
});
