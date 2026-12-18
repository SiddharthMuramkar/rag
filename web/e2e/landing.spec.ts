/**
 * Public marketing & catalog pages: Home (/), Curriculum (/curriculum + /lessons redirect),
 * How It Works (/how-it-works + /widgets redirect), Privacy (/privacy), Terms (/terms),
 * Login (/login), signed-in Home behavior, and attribution/claims gates.
 */
import { ATTRIBUTION } from "../src/copy/landing";
import { COURSE_TOTALS } from "../src/generated/courseOutline";
import type { CurriculumOverviewResponse } from "../src/generated/api";
import { assertCleanDiagnostics, expect, test, URLS, type E2EFixtures } from "./fixtures";
import { ACCOUNT_MENU_LABEL, expectNoJargon } from "./helpers/chrome";

type Page = E2EFixtures["signedInPage"];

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

test.describe("landing interactive story showcase", () => {
  test("renders the 4-chapter HeroStoryShowcase with local live controls and zero /api/ calls", async ({
    page,
    diagnostics,
  }) => {
    const apiRequests = trackApiRequests(page);
    await page.goto("/");

    await expect(
      page.getByRole("heading", { level: 1, name: /Understand money,?\s*business, and value\./i }),
    ).toBeVisible();

    const showcase = page.locator('[aria-label="Interactive learning story preview"]');
    await expect(showcase).toBeVisible();

    const tablist = showcase.getByRole("tablist", { name: "Preview chapters" });
    const tabs = tablist.getByRole("tab");
    await expect(tabs).toHaveCount(4);

    // Pause automatic cycling so deterministic chapter checks never race auto-advance.
    const playback = showcase.locator('[data-playback-control="true"]');
    await expect(playback).toBeVisible();
    if ((await playback.getAttribute("aria-pressed")) === "false") {
      await expect(playback).toHaveAttribute("aria-label", "Pause automatic story preview");
      await playback.click();
    }
    await expect(playback).toHaveAttribute("aria-pressed", "true");
    await expect(playback).toHaveAttribute("aria-label", "Resume automatic story preview");

    // Chapter 1: Plain English real ClinicInvoice picture
    await tablist.getByRole("tab", { name: "Plain English" }).click();
    await expect(showcase).toContainText("Your Clinic Made a Profit — Where Did the Cash Go?");
    await expect(showcase.getByRole("radio", { name: "Next month" })).toBeChecked();
    await expect(showcase).toContainText("$83,000");
    await showcase.getByRole("radio", { name: "This month" }).check();
    await expect(showcase).toContainText("$103,000");
    await expect(showcase).toContainText("$18,000");

    // Chapter 2: Live Models real TimeValueLine picture
    await tablist.getByRole("tab", { name: "Live Models" }).click();
    const rateSlider = showcase.getByRole("slider", { name: "Discount Rate (%)" });
    const yearsSlider = showcase.getByRole("slider", { name: "Time Horizon (Years)" });
    await expect(rateSlider).toBeVisible();
    await expect(yearsSlider).toBeVisible();
    await rateSlider.fill("12");
    await yearsSlider.fill("15");
    await expect(showcase).toContainText("12.00%");
    await expect(showcase).toContainText("15 years");
    await expect(showcase).toContainText("$68,109");

    // Chapter 3: Simpler View everyday analogy
    await tablist.getByRole("tab", { name: "Simpler View" }).click();
    await expect(showcase).toContainText("The Neighborhood Coffee Shop Test");

    // Chapter 4: Practice Check interactive choices
    await tablist.getByRole("tab", { name: "Practice Check" }).click();
    const examPanel = showcase.getByRole("tabpanel").last();
    const choiceButtons = examPanel.getByRole("button");
    expect(await choiceButtons.count()).toBeGreaterThanOrEqual(3);
    await choiceButtons.first().click();
    await expect(choiceButtons.first()).toHaveAttribute("aria-pressed", "true");
    await expect(examPanel.getByRole("status")).toBeVisible();

    expect(apiRequests, "guest Home must make zero /api/ requests").toEqual([]);
    assertCleanDiagnostics(diagnostics, "guest Home story showcase");
  });
});

test.describe("landing roadmap, curriculum catalog, how-it-works, and public routes", () => {
  test("roadmap and /curriculum match backend totals (7 courses, 163 lessons, 136 tests) with search/filter and /lessons redirect", async ({
    page,
    signedInPage,
    diagnostics,
  }) => {
    const res = await signedInPage.request.get(`${URLS.signedIn}/api/bff/api/curriculum`);
    expect(res.status()).toBe(200);
    const body = (await res.json()) as CurriculumOverviewResponse;
    expect(Array.isArray(body.tracks), "curriculum has a tracks array").toBe(true);
    const courses = [...body.tracks]
      .sort((a, b) => a.track.number - b.track.number)
      .map((overview) => {
        const sessions = overview.modules.flatMap((module) => module.sessions);
        return { lessons: sessions.length, tests: sessions.filter((s) => s.session.has_test).length };
      });
    const lessons = courses.reduce((sum, c) => sum + c.lessons, 0);
    const tests = courses.reduce((sum, c) => sum + c.tests, 0);
    expect({ tracks: courses.length, lessons, tests }).toEqual({ tracks: 7, lessons: 163, tests: 136 });
    expect({ tracks: courses.length, lessons, tests }).toEqual({ ...COURSE_TOTALS });

    // Home roadmap displays all 7 courses with matching lesson/test counts.
    await page.goto("/");
    const roadmap = page.locator('section[aria-labelledby="roadmap-heading"]');
    await expect(roadmap).toBeVisible();
    const cards = roadmap.locator("ol > li");
    await expect(cards).toHaveCount(courses.length);
    for (const [index, counts] of courses.entries()) {
      const card = cards.nth(index);
      await expect(card).toContainText(`Course ${index + 1}`);
      await expect(card).toContainText(`${counts.lessons} lessons`);
      if (counts.tests > 0) {
        await expect(card).toContainText(`${counts.tests} tests`);
      }
    }

    // /curriculum renders 7 courses, 163 lessons, search, track/level filters with zero /api/ calls.
    const apiRequests = trackApiRequests(page);
    await page.goto("/curriculum");
    await expect(page.getByRole("heading", { level: 1, name: /Seven courses, in order/i })).toBeVisible();
    await expect(page.locator('article[data-testid^="syllabus-course-"]')).toHaveCount(7);
    await expect(page.locator('ol[aria-label="Course sequence from Course 1 to Course 7"] > li')).toHaveCount(7);

    await page.getByRole("button", { name: /^Expand all$/i }).click();
    await expect(page.locator('li[data-testid^="syllabus-lesson-"]')).toHaveCount(lessons);

    const search = page.getByRole("searchbox", { name: "Search courses and lesson topics" });
    await search.fill("Balance sheet");
    const filteredCount = await page.locator('li[data-testid^="syllabus-lesson-"]').count();
    expect(filteredCount, "search narrows displayed lessons").toBeGreaterThan(0);
    expect(filteredCount).toBeLessThan(lessons);

    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(search).toHaveValue("");

    const levelGroup = page.getByRole("group", { name: "Filter by difficulty level" });
    await levelGroup.getByRole("button", { name: "Advanced", exact: true }).click();
    expect(await page.locator('article[data-testid^="syllabus-course-"]').count()).toBeLessThan(7);
    await page.getByRole("button", { name: /Clear filters/i }).click();
    await expect(page.locator('article[data-testid^="syllabus-course-"]')).toHaveCount(7);

    expect(apiRequests, "guest /curriculum must make zero /api/ requests").toEqual([]);

    // Legacy /lessons redirects to /curriculum.
    await page.goto("/lessons");
    await expect(page).toHaveURL((url) => url.pathname === "/curriculum");
    assertCleanDiagnostics(diagnostics, "roadmap + /curriculum + /lessons redirect");
  });

  test("/how-it-works ClinicPaymentDemo updates bank cash locally and /widgets redirects to /how-it-works", async ({
    page,
    diagnostics,
  }) => {
    const apiRequests = trackApiRequests(page);
    await page.goto("/how-it-works");

    await expect(
      page.getByRole("heading", { level: 1, name: /Your clinic made a profit\. Where did the cash go\?/i }),
    ).toBeVisible();

    const status = page.getByRole("status");
    await expect(page.getByRole("radio", { name: "Next month" })).toBeChecked();
    await expect(status).toContainText("$18,000");
    await expect(status).toContainText("$83,000");

    await page.getByRole("radio", { name: "This month" }).check();
    await expect(status).toContainText("$18,000");
    await expect(status).toContainText("$103,000");

    await expect(
      page.getByRole("link", { name: /Open the valuation workbench/i }),
    ).toHaveAttribute("href", "/learn/beta");

    expect(apiRequests, "guest /how-it-works must make zero /api/ requests").toEqual([]);

    await page.goto("/widgets");
    await expect(page).toHaveURL((url) => url.pathname === "/how-it-works");
    assertCleanDiagnostics(diagnostics, "/how-it-works and /widgets redirect");
  });

  test("/privacy, /terms, and /login load cleanly with zero console or 4xx errors", async ({
    page,
    diagnostics,
  }) => {
    const apiRequests = trackApiRequests(page);

    await page.goto("/");
    const footer = page.getByRole("contentinfo");
    await footer.getByRole("link", { name: "Privacy", exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/privacy");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoJargon(page, "/privacy");

    await page.goto("/terms");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoJargon(page, "/terms");
    expect(apiRequests, "guest /privacy and /terms must make zero /api/ requests").toEqual([]);

    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("google-logo")).toBeVisible();
    await expectNoJargon(page, "/login");

    assertCleanDiagnostics(diagnostics, "/privacy, /terms, and /login");
  });

  test("a signed-in visitor to / stays on Home and can continue to /learn", async ({
    signedInPage,
    signedInDiagnostics,
  }) => {
    await signedInPage.goto("/");
    await expect(signedInPage).toHaveURL((url) => url.pathname === "/");
    await expect(
      signedInPage.getByRole("heading", { level: 1, name: /Understand money,?\s*business, and value\./i }),
    ).toBeVisible();

    const banner = signedInPage.getByRole("banner");
    const startLearning = banner.getByRole("link", { name: "Start Learning", exact: true });
    await expect(startLearning).toBeVisible();
    await expect(startLearning).toHaveAttribute("href", "/learn");
    await expect(banner.getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true })).toBeVisible();
    await expect(banner.getByRole("link", { name: "Sign in", exact: true })).toHaveCount(0);
    await expect(
      signedInPage.getByRole("contentinfo").getByRole("link", { name: "Sign in", exact: true }),
    ).toHaveCount(0);

    await startLearning.click();
    await expect(signedInPage).toHaveURL((url) => url.pathname === "/learn");
    await expect(
      signedInPage.getByRole("heading", { level: 1, name: "Your course journey" }),
    ).toBeVisible();
    assertCleanDiagnostics(signedInDiagnostics, "signed-in Home -> /learn");
  });

  test("credits the source, says it is not investment advice, and makes no subscription or accuracy-guarantee claims", async ({
    page,
  }) => {
    await page.goto("/");
    const footer = page.getByRole("contentinfo");
    await expect(footer).toContainText(ATTRIBUTION);
    await expect(footer).toContainText(/not investment advice/i);

    const ownWords = await page.evaluate(() => {
      const parts = [
        document.title,
        document.querySelector('meta[name="description"]')?.getAttribute("content") ?? "",
      ];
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
      ["subscription pricing", /\b(free\s+trial|pricing|subscribe|subscription)\b/i],
      ["recurring price", /\$\d[\d,]*\s*\/\s*(mo|month|yr|year)\b|\bper\s+(month|year|week)\b/i],
    ];
    for (const [claim, pattern] of banned) {
      expect(ownWords.match(pattern)?.[0] ?? null, `landing makes a ${claim}: ${pattern}`).toBeNull();
    }
  });
});
