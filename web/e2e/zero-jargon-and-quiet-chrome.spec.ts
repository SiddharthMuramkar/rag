/**
 * Plain words and a quiet header on every page a learner can open: signed out, signed in, through a whole lesson and a
 * talk with the tutor, and in a short test and its result.
 */
import { JOURNEY_COPY } from "../src/copy/glass/lessons";
import { PROGRESS_COPY } from "../src/copy/glass/progress";
import { HISTORY } from "../src/copy/history";
import { LESSONS } from "../src/copy/lessons";
import { NOTEBOOK } from "../src/copy/notebook";
import { PROGRESS } from "../src/copy/progress";
import { PLAYER } from "../src/copy/player";
import { VALUE } from "../src/copy/value";
import { WORKBOOK } from "../src/copy/workbook";
import {
  STEPS,
  answerStep,
  completeTest,
  createAttempt,
  expect,
  expectWrapUp,
  firstLessonIds,
  goOn,
  openLesson,
  orderedLessons,
  resetLearner,
  test,
  URLS,
  type E2EFixtures,
} from "./fixtures";
import {
  closeAccountMenu,
  expectNoDevLinks,
  expectNoIdentityInHeader,
  expectNoJargon,
  expectQuietHeader,
  openAccountMenu,
} from "./helpers/chrome";

type Page = E2EFixtures["signedInPage"];
type Locator = ReturnType<Page["locator"]>;

/** Public pages with a header that a signed-out visitor can open. */
const SIGNED_OUT_PAGES = ["/", "/curriculum", "/login", "/privacy", "/terms"] as const;

/** Privacy has to say who signs people in and what the browser keeps, by the names they really have. */
const namedOn = (path: string): string[] => (path === "/privacy" ? ["workos", "ragbot"] : []);

interface AppPage {
  path: string;
  heading: string | RegExp;
  /** Visible once the page has finished loading (whatever the outcome), so the scan sees it settled. */
  settled: (page: Page) => Locator;
  /** What a signed-in learner must see once loaded; checked after the scans. */
  content: (page: Page) => Locator;
}

const firstHeading = (page: Page) => page.locator("h1").first();

const SIGNED_IN_PAGES: readonly AppPage[] = [
  { path: "/", heading: /Understand money,?\s*business, and value\./, settled: firstHeading, content: firstHeading },
  { path: "/curriculum", heading: /Seven courses, in order\./, settled: firstHeading, content: firstHeading },
  {
    path: "/learn",
    heading: JOURNEY_COPY.heading,
    settled: (page) => page.getByTestId("journey-hero"),
    content: (page) => page.getByTestId("journey-primary-cta"),
  },
  ...[1, 2, 3, 4].map((step) => ({
    path: `/value?step=${step}`,
    heading: VALUE.title,
    settled: (page: Page) => page.getByRole("heading", { level: 2, name: VALUE.titles[step - 1] }),
    content: (page: Page) => page.locator(".value-picture .scene"),
  })),
  { path: "/value?own=1", heading: VALUE.title, settled: (page) => page.locator(".ask"), content: (page) => page.locator(".ask") },
  { path: "/value/full", heading: WORKBOOK.title, settled: firstHeading, content: firstHeading },
  {
    path: "/notebook",
    heading: NOTEBOOK.title,
    settled: (page) => page.getByTestId("saved-widgets-empty"),
    content: (page) => page.getByTestId("saved-widgets-empty"),
  },
  {
    path: "/notebook?tab=formulas",
    heading: NOTEBOOK.title,
    settled: (page) => page.getByTestId("formula-vault-empty"),
    content: (page) => page.getByTestId("formula-vault-empty"),
  },
  {
    path: "/notebook?tab=review",
    heading: NOTEBOOK.title,
    settled: (page) => page.getByRole("region", { name: PROGRESS_COPY.whatYouKnow }),
    content: (page) => page.getByRole("region", { name: PROGRESS_COPY.whatYouKnow }).getByRole("listitem").first(),
  },
  {
    path: "/history",
    heading: HISTORY.title,
    settled: (page) => page.locator("#main-content").getByText(HISTORY.empty),
    content: (page) => page.locator("#main-content").getByRole("link", { name: HISTORY.now }),
  },
  { path: "/privacy", heading: /privacy/i, settled: firstHeading, content: firstHeading },
  { path: "/terms", heading: /terms/i, settled: firstHeading, content: firstHeading },
];

/** Visible chrome text outside [data-course-content] must never contain "Studio". */
async function expectNoStudioCopy(page: Page, label: string): Promise<void> {
  const chrome = await page.evaluate(() => {
    const clone = document.body.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("[data-course-content], script, style, noscript").forEach((n) => n.remove());
    return clone.textContent ?? "";
  });
  expect(chrome, `${label}: learner-facing chrome must not mention "Studio"`).not.toMatch(/\bstudio\b/i);
}

/** Loading states that must be gone before a scan, so the scan sees the settled page. */
async function expectSettled(page: Page): Promise<void> {
  for (const loading of [
    LESSONS.finding,
    PROGRESS.loading,
    HISTORY.loading,
    NOTEBOOK.widgets.loading,
    NOTEBOOK.vault.loading,
  ]) {
    await expect(page.getByRole("status").filter({ hasText: loading })).toHaveCount(0);
  }
}

/** Scans the page with the Account menu open, then closes it with Escape. */
async function scanWithAccountMenu(page: Page, label: string, allow: readonly string[] = []): Promise<void> {
  await openAccountMenu(page);
  await expectNoJargon(page, `${label} + Account menu`, allow);
  await expectNoStudioCopy(page, `${label} + Account menu`);
  await expectNoIdentityInHeader(page, `${label} + Account menu`);
  await expectNoDevLinks(page, `${label} + Account menu`);
  await closeAccountMenu(page);
}

test.describe("zero jargon, zero Studio copy, and quiet chrome", () => {
  test("signed-out pages use plain words, zero Studio copy, and a quiet header", async ({ page }) => {
    for (const path of SIGNED_OUT_PAGES) {
      await test.step(path, async () => {
        const res = await page.goto(path);
        expect(res?.status(), `${path} status`).toBe(200);
        await expect(page.locator("h1").first()).toBeVisible();
        await expectQuietHeader(page, { signedIn: false, label: `signed out ${path}` });
        await expectNoJargon(page, `signed out ${path}`, namedOn(path));
        await expectNoStudioCopy(page, `signed out ${path}`);
      });
    }
  });

  for (const app of SIGNED_IN_PAGES) {
    test(`signed in ${app.path} uses plain words and zero Studio copy, with and without the Account menu`, async ({
      signedInPage,
    }) => {
      resetLearner();
      const res = await signedInPage.goto(app.path);
      expect(res?.status(), `${app.path} status`).toBe(200);
      await expect(signedInPage.getByRole("heading", { level: 1, name: app.heading })).toBeVisible();
      await expect(app.settled(signedInPage).first()).toBeVisible();
      await expectSettled(signedInPage);
      await expectQuietHeader(signedInPage, { signedIn: true, label: `signed in ${app.path}` });
      await expectNoJargon(signedInPage, `signed in ${app.path}`, namedOn(app.path));
      await expectNoStudioCopy(signedInPage, `signed in ${app.path}`);
      await scanWithAccountMenu(signedInPage, `signed in ${app.path}`, namedOn(app.path));
      await expect(app.content(signedInPage), `${app.path} content for a signed-in learner`).toBeVisible();
    });
  }

  test("a lesson uses plain words from its first step to its last page, and in a talk with the tutor", async ({
    signedInPage,
  }) => {
    resetLearner();
    const [firstLesson] = firstLessonIds(1);
    const scan = async (label: string) => {
      await expectNoJargon(signedInPage, label);
      await expectNoStudioCopy(signedInPage, label);
      await expectNoDevLinks(signedInPage, label);
    };
    await openLesson(signedInPage, firstLesson);
    await expectQuietHeader(signedInPage, { signedIn: true, label: "lesson" });
    await signedInPage.getByRole("button", { name: PLAYER.simpler, exact: true }).click();
    for (const step of STEPS) {
      await answerStep(signedInPage, firstLesson, step, "wrong");
      await scan(`lesson step ${step}`);
      await goOn(signedInPage);
    }
    await expectWrapUp(signedInPage);
    await scan("the last page of a lesson");
    await scanWithAccountMenu(signedInPage, "lesson");
  });

  test("short test in progress and result view use plain words and zero Studio copy", async ({
    signedInPage,
  }) => {
    resetLearner();
    const testLesson = orderedLessons().find((entry) => entry.hasTest);
    if (!testLesson) throw new Error("Content has no lesson that ends with a short test.");
    const unlock = await signedInPage.request.put(`${URLS.signedIn}/api/bff/api/curriculum/preferences`, {
      data: { unlock_all: true },
    });
    expect(unlock.status()).toBe(200);
    const assessmentId = await createAttempt(signedInPage.request, testLesson.sessionId);

    const res = await signedInPage.goto(`/test/${encodeURIComponent(assessmentId)}`);
    expect(res?.status()).toBe(200);
    await expect(signedInPage.getByTestId("test-question")).toBeVisible();
    await expectQuietHeader(signedInPage, { signedIn: true, label: "short test in progress" });
    await expectNoJargon(signedInPage, "short test in progress");
    await expectNoStudioCopy(signedInPage, "short test in progress");
    await scanWithAccountMenu(signedInPage, "short test");

    await completeTest(signedInPage, signedInPage.request, assessmentId, "correct");
    await expect(signedInPage.getByTestId("test-result")).toBeVisible();
    await expectQuietHeader(signedInPage, { signedIn: true, label: "short test result" });
    await expectNoJargon(signedInPage, "short test result");
    await expectNoStudioCopy(signedInPage, "short test result");
  });
});
