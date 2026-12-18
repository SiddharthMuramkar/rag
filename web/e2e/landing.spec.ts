/**
 * Landing page (/): the interactive TimeValueLine sample, the class list, the FAQ,
 * public redirects, the calls to action, signed-in Home behavior, and the claims gate.
 */
import { SIGN_IN_HREF } from "../src/components/chrome/AppHeader";
import { ATTRIBUTION, COURSE, FOOTER } from "../src/copy/landing";
import { COURSE_TOTALS } from "../src/generated/courseOutline";
import type { CurriculumOverviewResponse } from "../src/generated/api";
import { expect, test, URLS, type E2EFixtures } from "./fixtures";

type Page = E2EFixtures["signedInPage"];

const sampleSection = (page: Page) => page.locator("#try-a-lesson");
const rateSlider = (page: Page) => sampleSection(page).getByRole("slider", { name: "Discount Rate (%)" });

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

test.describe("landing interactive lesson sample", () => {
  test("renders the live TimeValueLine sample at 8.5% without any /api/ requests", async ({ page }) => {
    const apiRequests = trackApiRequests(page);
    await page.goto("/");

    const sample = sampleSection(page);
    await expect(sample).toBeVisible();
    await expect(rateSlider(page)).toBeVisible();
    await expect(sample.getByRole("img", { name: /Discounted cash flow timeline/i })).toBeVisible();
    await expect(sample).toContainText("$787,362");
    await expect(sample).toContainText("8.50%");
    await expect(sample).toContainText("34.4%");
    await expect(sample).toContainText("$53,074");
    await expect(sample).toContainText(/Sample tutor/i);
    expect(apiRequests, "guest Home must make zero /api/ requests").toEqual([]);
  });

  test("prediction choices and rate presets update TimeValueLine deterministically with zero /api/ calls", async ({
    page,
  }) => {
    const apiRequests = trackApiRequests(page);
    await page.goto("/");
    const sample = sampleSection(page);
    await expect(sample).toBeVisible();

    await sample.getByRole("button", { name: /Rises above/i }).click();
    await expect(sample.getByRole("status").first()).toBeVisible();

    await sample.getByRole("button", { name: /Drops below/i }).click();
    await expect(sample.getByTestId("sample-takeaway")).toBeVisible();

    const preset15 = sample.getByRole("button", { name: "15%", exact: true });
    await preset15.click();
    await expect(preset15).toHaveAttribute("aria-pressed", "true");
    await expect(sample).toContainText("$602,252");
    await expect(sample).toContainText("15.00%");
    await expect(sample).toContainText("49.8%");
    await expect(sample).toContainText("$29,662");

    const preset0 = sample.getByRole("button", { name: "0%", exact: true });
    await preset0.click();
    await expect(preset0).toHaveAttribute("aria-pressed", "true");
    await expect(sample).toContainText("$1,200,000");
    await expect(sample).toContainText("0.00%");
    await expect(sample).toContainText("0.0%");
    await expect(sample).toContainText("$120,000");

    expect(apiRequests, "sample prediction and presets must make zero /api/ requests").toEqual([]);
  });

  test("keyboard slider adjustment, Put more simply toggle, and Reset work locally with zero /api/ calls", async ({
    page,
  }) => {
    const apiRequests = trackApiRequests(page);
    await page.goto("/");
    const sample = sampleSection(page);
    const slider = rateSlider(page);

    await expect(slider).toHaveValue("8.5");
    await slider.focus();
    await page.keyboard.press("ArrowRight");
    await expect(slider).toHaveValue("8.75");
    await expect(sample).toContainText("8.75%");
    await page.keyboard.press("ArrowLeft");
    await expect(slider).toHaveValue("8.5");
    await expect(sample).toContainText("$787,362");

    const simplerToggle = sample.getByRole("button", { name: /Put more simply/i });
    await expect(simplerToggle).toHaveAttribute("aria-pressed", "false");
    await simplerToggle.click();
    await expect(simplerToggle).toHaveAttribute("aria-pressed", "true");

    await sample.getByRole("button", { name: "15%", exact: true }).click();
    await expect(sample).toContainText("$602,252");

    await sample.getByRole("button", { name: /^Reset$/i }).click();
    await expect(slider).toHaveValue("8.5");
    await expect(sample).toContainText("$787,362");
    await expect(sample).toContainText("8.50%");
    await expect(simplerToggle).toHaveAttribute("aria-pressed", "false");

    expect(apiRequests, "slider, simpler toggle, and Reset must make zero /api/ requests").toEqual([]);
  });
});

test.describe("landing page content", () => {
  test("all FAQ answers open", async ({ page }) => {
    await page.goto("/");
    const items = page.locator("#faq").getByTestId("faq-item");
    const count = await items.count();
    expect(count).toBeGreaterThanOrEqual(6);
    for (let index = 0; index < count; index += 1) {
      const item = items.nth(index);
      await expect(item).not.toHaveAttribute("open");
      await item.locator("summary").click();
      await expect(item).toHaveAttribute("open", "");
      await expect(item.locator("p").first()).toBeVisible();
      await expect(item.locator("p").first()).not.toBeEmpty();
    }
  });

  test("the class list matches the course the backend serves, including /lessons and redirects", async ({
    page,
    signedInPage,
  }) => {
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
    await expect(page.locator("#course")).toContainText(new RegExp(`${classes.length} classes`, "i"));
    await expect(page.locator("#course")).toContainText(new RegExp(`${lessons} lessons`, "i"));
    for (const [index, counts] of classes.entries()) {
      await expect(blocks.nth(index).getByTestId("course-class-counts")).toHaveText(
        COURSE.counts(counts.lessons, counts.tests),
      );
    }

    await page.goto("/lessons");
    await expect(page.getByRole("heading", { level: 1, name: new RegExp(`${lessons} lessons`, "i") })).toBeVisible();
    for (let i = 1; i <= classes.length; i += 1) {
      await expect(page.locator(`#class-${i}`)).toBeVisible();
    }
    await page.getByRole("button", { name: /Expand all/i }).click();
    await expect(page.locator("#class-1 ol li, #class-2 ol li, #class-3 ol li, #class-4 ol li, #class-5 ol li, #class-6 ol li, #class-7 ol li")).toHaveCount(
      lessons,
    );

    await page.goto("/curriculum");
    await expect(page).toHaveURL((url) => url.pathname === "/lessons");

    await page.goto("/how-it-works");
    await expect(page).toHaveURL((url) => url.pathname === "/" && url.hash === "#how-it-works");
  });

  test("Sign in goes to sign-in with returnTo=/learn and Browse lessons opens /lessons", async ({ page }) => {
    await page.goto("/");
    const signInLinks = page.locator(`a[href="${SIGN_IN_HREF}"]`);
    expect(await signInLinks.count()).toBeGreaterThanOrEqual(1);

    const lessonsLinks = page.locator('a[href="/lessons"]');
    expect(await lessonsLinks.count()).toBeGreaterThanOrEqual(1);
    await lessonsLinks.first().click();
    await expect(page).toHaveURL((url) => url.pathname === "/lessons");

    await page.goto("/");
    await page.getByRole("banner").getByRole("link", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("returnTo") === "/learn");
  });

  test("a signed-in visitor to / stays on Home and can continue to /learn", async ({ signedInPage }) => {
    await signedInPage.goto("/");
    await expect(signedInPage).toHaveURL((url) => url.pathname === "/");
    await expect(signedInPage.locator("#hero-heading")).toBeVisible();

    const banner = signedInPage.getByRole("banner");
    const continueLink = banner.getByRole("link", { name: "Continue learning", exact: true });
    await expect(continueLink).toBeVisible();
    await expect(continueLink).toHaveAttribute("href", "/learn");
    await expect(banner.getByRole("button", { name: "Account", exact: true })).toBeVisible();
    await expect(banner.getByRole("link", { name: "Sign in", exact: true })).toHaveCount(0);

    await continueLink.click();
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
