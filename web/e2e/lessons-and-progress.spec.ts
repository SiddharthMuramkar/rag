/**
 * The lesson list (/learn) and the notebook review tab (/notebook?tab=review) in a real browser: for someone new, for
 * someone partway through, for someone who wants a certain lesson, and while the backend is away.
 */
import { LESSONS } from "../src/copy/lessons";
import { stepOf } from "../src/copy/glass/strings";
import { JOURNEY_COPY } from "../src/copy/glass/lessons";
import { PROGRESS_COPY } from "../src/copy/glass/progress";
import { PROGRESS } from "../src/copy/progress";
import { OFFLINE_MOCK_COOKIE_NAME, OFFLINE_MOCK_SIGNED_OUT_VALUE } from "../src/lib/auth/config";
import { assertNoHorizontalOverflow, expect, firstLessonIds, lessonPath, resetLearner, test, URLS, VIEWPORTS, type E2EFixtures } from "./fixtures";
import { expectNoJargon, expectQuietHeader } from "./helpers/chrome";
import { expectEasyToTap } from "./helpers/taps";

type Page = E2EFixtures["signedInPage"];

const [FIRST, SECOND, THIRD] = firstLessonIds(3);
const LESSON_CALLS = /\/learn\/session\./;

/** Gets a lesson as far as a step, or all the way to the end, the way the lesson page reports it. */
async function reach(page: Page, id: string, step: 1 | 2 | 3, finish = false): Promise<void> {
  const lesson = `${URLS.signedIn}/api/bff/api/classroom/${encodeURIComponent(id)}`;
  expect((await page.request.put(`${lesson}/progress`, { data: { step, answers: {}, positions: {} } })).status()).toBe(200);
  if (finish) expect((await page.request.post(`${lesson}/finish`)).status()).toBe(200);
}

const cta = (page: Page) => page.getByTestId("journey-primary-cta");
const courses = (page: Page) => page.locator('[data-testid^="journey-course-"]');
/** The list stays alive, hidden, behind the lesson it opened, so this looks inside the lesson. */
const stepTitle = (page: Page) => page.locator(".pl-room h2.pl-title");
const row = (page: Page, id: string) => page.getByTestId(`journey-lesson-${id}`);
const stepButton = (page: Page) => page.getByTestId("step-pill");
const known = (page: Page) => page.getByRole("region", { name: PROGRESS_COPY.whatYouKnow });

test.beforeEach(() => void resetLearner());

test.describe("the lesson list", () => {
  test("greets someone new, and the first tap opens lesson 1", async ({ signedInPage: page }) => {
    await page.goto("/learn");
    await expect(page.getByTestId("journey-hero").getByRole("heading", { level: 1, name: JOURNEY_COPY.heading })).toBeVisible();
    await expect(cta(page)).toContainText("Start learning");
    await cta(page).click();
    await expect(page).toHaveURL(new RegExp(`${lessonPath(FIRST)}$`));
    await expect(stepTitle(page)).toBeVisible();
  });

  test("goes back to the step someone was on", async ({ signedInPage: page }) => {
    await reach(page, FIRST, 3, true);
    await reach(page, SECOND, 2);
    await page.goto("/learn");
    await expect(page.getByTestId("journey-up-next")).toContainText(stepOf(2, 3));
    await expect(cta(page)).toContainText("Continue");
    await cta(page).click();
    await expect(page).toHaveURL(new RegExp(`${lessonPath(SECOND)}$`));
    await expect(stepTitle(page)).toBeVisible();
    await expect(stepButton(page)).toHaveAccessibleName(/Step 2 of 3/i);
  });

  test("answers a tap straight away, even when the lesson takes seconds to arrive", async ({ signedInPage: page }) => {
    await reach(page, FIRST, 3, true);
    // From the start, or the list has quietly fetched the lesson before the tap and there is nothing to wait for.
    await page.route(LESSON_CALLS, async (route) => {
      await new Promise((later) => setTimeout(later, 2500));
      await route.continue();
    });
    await page.goto("/learn");
    await expect(cta(page)).toBeVisible();
    const first = row(page, FIRST).getByRole("link");
    await first.click();
    await expect(first).toContainText(LESSONS.opening, { timeout: 400 });
    await expect(page).toHaveURL(new RegExp(`${lessonPath(FIRST)}$`));
  });

  test("explains a closed lesson, and opens every lesson from there", async ({ signedInPage: page }) => {
    await page.goto("/learn");
    const closed = row(page, THIRD);
    await expect(closed).toHaveAttribute("data-locked", "true");
    await closed.getByRole("button").first().click();
    await expect(closed).toContainText("Opens after you finish");
    await closed.getByRole("button", { name: JOURNEY_COPY.unlockAllLabel }).click();
    await expect(page.getByRole("switch", { name: /unlock all lessons|open every lesson/i })).toBeChecked();
    await expect(row(page, THIRD)).toHaveAttribute("data-locked", "false");
    await page.reload();
    await expect(row(page, THIRD).getByRole("link")).toBeVisible();
  });

  test("finds a lesson by a word or by a question", async ({ signedInPage: page }) => {
    await page.goto("/learn");
    const box = page.getByRole("searchbox", { name: LESSONS.find });
    await box.fill("inflation");
    await expect(page.locator(".found li").first()).toContainText("Inflation");
    await box.fill("why is there less in the bank");
    await expect(page.locator(".found li").first()).toContainText("less in the bank");
    await box.press("Escape");
    await expect(courses(page)).toHaveCount(7);
  });

  test("still opens lessons while the backend is away, and says so once", async ({ signedInPage: page, signedInDiagnostics }) => {
    signedInDiagnostics.optOut();
    await page.route("**/api/bff/**", (route) => route.abort());
    await page.goto("/learn");
    await expect(courses(page)).toHaveCount(7);
    await expect(page.getByText(LESSONS.lostNew)).toHaveCount(1);
    await cta(page).click();
    await expect(stepTitle(page)).toBeVisible();
  });
});

test.describe("the notebook review tab and legacy redirects", () => {
  test("takes in anyone who still has the address of /map or /progress in a single 308 hop, signed in or not", async ({ signedInPage: page }) => {
    const cases = [
      { old: "/map", expectedPath: "/notebook", expectedTab: null },
      { old: "/map/track-2", expectedPath: "/notebook", expectedTab: null },
      { old: "/map?concept=concept.income_statement", expectedPath: "/notebook", expectedTab: null },
      { old: "/progress", expectedPath: "/notebook", expectedTab: "review" },
      { old: "/progress/review", expectedPath: "/notebook", expectedTab: "review" },
    ] as const;
    for (const { old, expectedPath, expectedTab } of cases) {
      for (const mock of ["1", OFFLINE_MOCK_SIGNED_OUT_VALUE]) {
        const res = await page.request.get(`${URLS.signedIn}${old}`, { maxRedirects: 0, headers: { cookie: `${OFFLINE_MOCK_COOKIE_NAME}=${mock}` } });
        expect(res.status(), old).toBe(308);
        const location = new URL(res.headers()["location"] ?? "", URLS.signedIn);
        expect(location.pathname, old).toBe(expectedPath);
        expect(location.searchParams.get("tab"), old).toBe(expectedTab);
      }
    }
  });

  test("shows a newcomer the lines lesson 1 will add", async ({ signedInPage: page }) => {
    await page.goto("/notebook?tab=review");
    await expect(page.getByText(PROGRESS.firstText)).toBeVisible();
    await expect(known(page).getByRole("listitem")).toHaveCount(3);
    await page.getByRole("link", { name: "Start the first lesson" }).click();
    await expect(page).toHaveURL(new RegExp(`${lessonPath(FIRST)}$`));
  });

  test("lists what finished lessons taught, and each line goes back to its step", async ({ signedInPage: page }) => {
    await reach(page, FIRST, 3, true);
    await page.goto("/notebook?tab=review");
    const lines = known(page).getByRole("listitem");
    await expect(lines).toHaveCount(3);
    await lines.nth(1).getByRole("link").click();
    // The step leaves the address once the lesson has opened there.
    await expect(page).toHaveURL(new RegExp(`${lessonPath(FIRST)}$`));
    await expect(stepButton(page)).toHaveAccessibleName(/Step 2 of 3/i);
  });
});

for (const [name, size] of Object.entries(VIEWPORTS)) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`both pages fit, read plainly and keep a quiet header (${name}, ${colorScheme})`, async ({ signedInPage: page }) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme });
      await reach(page, FIRST, 3, true);
      for (const [path, ready] of [
        ["/learn", "[data-testid=journey-hero]"],
        ["/notebook", "[data-testid=saved-widgets-empty]"],
        ["/notebook?tab=review", "[data-testid=progress-know]"],
      ] as const) {
        await page.goto(path);
        await expect(page.locator(ready).first()).toBeVisible();
        await assertNoHorizontalOverflow(page, path);
        await expectQuietHeader(page, { signedIn: true, label: path });
        await expectNoJargon(page, path);
        await expectEasyToTap(page, path);
      }
    });
  }
}
