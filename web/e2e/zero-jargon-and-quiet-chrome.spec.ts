/**
 * Zero jargon, zero "Studio" copy, and quiet chrome across every learner-facing route:
 * - Signed out: /, /curriculum, /how-it-works, /login, /privacy, /terms, and /learn/beta gate.
 * - Signed in: /, /curriculum, /how-it-works, /learn, /learn/[sessionId] (with StepPopover,
 *   SyllabusDrawer, SourcesSheet, ConceptSheet, Account menu), /learn/beta (Guided + Valuation
 *   guide + Full workbook model), /test/[assessmentId] (in-progress + result), /progress,
 *   /history, /privacy, /terms.
 */
import { MAP_COPY } from "../src/copy/map";
import { HISTORY_COPY, PROGRESS_COPY } from "../src/copy/progress";
import { CONCEPT_SHEET, LESSON_PAGE } from "../src/copy/lesson";
import {
  completeTest,
  createAttempt,
  expect,
  firstLessonIds,
  lessonPath,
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
const SIGNED_OUT_PAGES = ["/", "/curriculum", "/how-it-works", "/login", "/privacy", "/terms"] as const;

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
  {
    path: "/",
    heading: /Understand money,?\s*business, and value\./i,
    settled: (page) => page.getByRole("tablist", { name: "Preview chapters" }),
    content: (page) => page.getByRole("tablist", { name: "Preview chapters" }),
  },
  {
    path: "/curriculum",
    heading: /Seven courses, in order/i,
    settled: (page) => page.getByRole("searchbox", { name: "Search courses and lesson topics" }),
    content: (page) => page.locator('article[data-testid^="syllabus-course-"]').first(),
  },
  {
    path: "/how-it-works",
    heading: /Your clinic made a profit\. Where did the cash go\?/i,
    settled: (page) => page.getByRole("radio", { name: "This month" }),
    content: (page) => page.getByRole("radio", { name: "This month" }),
  },
  {
    path: "/learn",
    heading: "Your course journey",
    settled: (page) => page.getByTestId("journey-summary"),
    content: (page) => page.getByTestId("journey-primary-cta"),
  },
  {
    path: "/map",
    heading: MAP_COPY.title,
    settled: (page) => page.getByTestId("map-summary"),
    content: (page) => page.locator('[data-widget="ConceptMap"]'),
  },
  {
    path: "/progress",
    heading: "Your progress",
    settled: (page) => page.getByTestId("progress-know"),
    content: (page) => page.getByTestId("progress-know"),
  },
  {
    path: "/history",
    heading: "History",
    settled: (page) => {
      const main = page.locator("#main-content");
      return main
        .getByRole("link", { name: HISTORY_COPY.progressLink, exact: true })
        .or(main.getByRole("link", { name: HISTORY_COPY.signIn, exact: true }))
        .or(main.getByRole("alert"));
    },
    content: (page) =>
      page.locator("#main-content").getByRole("link", { name: HISTORY_COPY.progressLink, exact: true }),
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
  await expect(page.getByTestId("lessons-loading")).toHaveCount(0);
  for (const loading of [
    MAP_COPY.loading,
    PROGRESS_COPY.loading,
    HISTORY_COPY.loading,
    LESSON_PAGE.opening,
  ]) {
    await expect(page.getByRole("status").filter({ hasText: loading })).toHaveCount(0);
  }
}

/** Scans the page with the Account menu open, then closes it with Escape. */
async function scanWithAccountMenu(page: Page, label: string): Promise<void> {
  await openAccountMenu(page);
  await expectNoJargon(page, `${label} + Account menu`);
  await expectNoStudioCopy(page, `${label} + Account menu`);
  await expectNoIdentityInHeader(page, `${label} + Account menu`);
  await expectNoDevLinks(page, `${label} + Account menu`);
  await closeAccountMenu(page);
}

/** First term chip in the lesson; continues the lesson (bounded) until the tutor shows one. */
async function firstTermChip(page: Page): Promise<Locator> {
  const chips = page.getByTestId("term-chip");
  const messages = page.getByTestId("tutor-message");
  for (let turn = 0; turn < 6 && (await chips.count()) === 0; turn += 1) {
    const before = await messages.count();
    await page.getByTestId("continue-button").click();
    await expect(messages).toHaveCount(before + 1);
  }
  await expect(chips.first(), "a term chip within the first lesson steps").toBeVisible();
  return chips.first();
}

test.describe("zero jargon, zero Studio copy, and quiet chrome", () => {
  test("signed-out pages use plain words, zero Studio copy, and a quiet header", async ({ page }) => {
    for (const path of SIGNED_OUT_PAGES) {
      await test.step(path, async () => {
        const res = await page.goto(path);
        expect(res?.status(), `${path} status`).toBe(200);
        await expect(page.locator("h1").first()).toBeVisible();
        await expectQuietHeader(page, { signedIn: false, label: `signed out ${path}` });
        await expectNoJargon(page, `signed out ${path}`);
        await expectNoStudioCopy(page, `signed out ${path}`);
      });
    }

    await test.step("/learn/beta offline workbench", async () => {
      const res = await page.goto("/learn/beta");
      expect(res?.status(), "/learn/beta status").toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: "Value a business" })).toBeVisible();
      await expectQuietHeader(page, { signedIn: false, label: "offline /learn/beta" });
      await expectNoJargon(page, "offline /learn/beta");
      await expectNoStudioCopy(page, "offline /learn/beta");
      await expectNoDevLinks(page, "offline /learn/beta");
    });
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
      await expectNoJargon(signedInPage, `signed in ${app.path}`);
      await expectNoStudioCopy(signedInPage, `signed in ${app.path}`);
      await scanWithAccountMenu(signedInPage, `signed in ${app.path}`);
      await expect(app.content(signedInPage), `${app.path} content for a signed-in learner`).toBeVisible();
    });
  }

  test("lesson workspace, SyllabusDrawer, StepPopover, SourcesSheet, and ConceptSheet use plain words", async ({
    signedInPage,
  }) => {
    resetLearner();
    const [firstLesson] = firstLessonIds(1);
    const res = await signedInPage.goto(lessonPath(firstLesson));
    expect(res?.status()).toBe(200);
    await expect(signedInPage.getByTestId("tutor-message").first()).toBeVisible();
    const stepPill = signedInPage.getByTestId("step-pill");
    await expect(stepPill).toBeVisible();
    await expectSettled(signedInPage);

    await expectQuietHeader(signedInPage, { signedIn: true, label: "lesson" });
    await expectNoJargon(signedInPage, "lesson");
    await expectNoStudioCopy(signedInPage, "lesson");

    await test.step("syllabus drawer", async () => {
      const breadcrumb = signedInPage.getByTestId("lesson-breadcrumb-trigger");
      await breadcrumb.click();
      const drawer = signedInPage.getByRole("dialog", { name: "Course syllabus" });
      await expect(drawer).toBeVisible();
      await expectNoJargon(signedInPage, "lesson + syllabus drawer");
      await expectNoStudioCopy(signedInPage, "lesson + syllabus drawer");
      await expectNoDevLinks(signedInPage, "lesson + syllabus drawer");
      await signedInPage.keyboard.press("Escape");
      await expect(drawer).toBeHidden();
    });

    await test.step("step list", async () => {
      await stepPill.click();
      const popover = signedInPage.getByTestId("step-popover");
      await expect(popover).toBeVisible();
      await expect(stepPill).toHaveAttribute("aria-expanded", "true");
      await expectNoJargon(signedInPage, "lesson + step list");
      await expectNoStudioCopy(signedInPage, "lesson + step list");
      await expectNoDevLinks(signedInPage, "lesson + step list");
      await signedInPage.keyboard.press("Escape");
      await expect(popover).toHaveCount(0);
    });

    await test.step("sources sheet (when citations are present)", async () => {
      const sourcesTrigger = signedInPage.getByTestId("sources-trigger");
      if ((await sourcesTrigger.count()) > 0 && (await sourcesTrigger.isVisible())) {
        await sourcesTrigger.click();
        const sheet = signedInPage.locator("#evidence-drawer");
        await expect(sheet).toBeVisible();
        await expectNoJargon(signedInPage, "lesson + sources sheet");
        await expectNoStudioCopy(signedInPage, "lesson + sources sheet");
        await expectNoDevLinks(signedInPage, "lesson + sources sheet");
        await signedInPage.keyboard.press("Escape");
        await expect(sheet).toBeHidden();
      }
    });

    await test.step("concept sheet", async () => {
      await (await firstTermChip(signedInPage)).click();
      const sheet = signedInPage.getByTestId("concept-sheet");
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole("status").filter({ hasText: CONCEPT_SHEET.loading })).toHaveCount(0);
      await expect(sheet.getByRole("alert")).toHaveCount(0);
      await expectNoJargon(signedInPage, "lesson + concept sheet");
      await expectNoStudioCopy(signedInPage, "lesson + concept sheet");
      await expectNoDevLinks(signedInPage, "lesson + concept sheet");
      await signedInPage.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
    });

    await test.step("Account menu", async () => {
      await expectQuietHeader(signedInPage, { signedIn: true, label: "lesson after a few steps" });
      await scanWithAccountMenu(signedInPage, "lesson");
    });
  });

  test("signed in /learn/beta (guided, valuation guide, full workbook) uses plain words and zero Studio copy", async ({
    signedInPage,
  }) => {
    resetLearner();
    const res = await signedInPage.goto("/learn/beta");
    expect(res?.status()).toBe(200);
    await expect(signedInPage.getByRole("heading", { level: 1, name: "Value a business" })).toBeVisible();
    await expectQuietHeader(signedInPage, { signedIn: true, label: "signed in /learn/beta guided" });
    await expectNoJargon(signedInPage, "signed in /learn/beta guided");
    await expectNoStudioCopy(signedInPage, "signed in /learn/beta guided");

    // Step 4 -> Valuation guide slide-over
    await signedInPage.getByRole("list", { name: "Valuation steps" }).getByRole("button", { name: /Estimate a value/ }).click();
    await signedInPage.getByRole("button", { name: "Valuation guide" }).click();
    const guide = signedInPage.getByRole("dialog", { name: /Valuation guide/i });
    await expect(guide).toBeVisible();
    await expectNoJargon(signedInPage, "/learn/beta valuation guide");
    await expectNoStudioCopy(signedInPage, "/learn/beta valuation guide");
    await expectNoDevLinks(signedInPage, "/learn/beta valuation guide");
    await signedInPage.keyboard.press("Escape");
    await expect(guide).toBeHidden();

    // Switch to Full workbook model
    await signedInPage.getByRole("button", { name: "Full workbook model" }).click();
    await expect(signedInPage.getByRole("heading", { level: 1, name: "FCFF Intrinsic Valuator" })).toBeVisible();
    await expectNoJargon(signedInPage, "/learn/beta full workbook");
    await expectNoStudioCopy(signedInPage, "/learn/beta full workbook");
    await scanWithAccountMenu(signedInPage, "/learn/beta");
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
