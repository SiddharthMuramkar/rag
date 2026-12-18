/**
 * Zero jargon and quiet chrome (port of aed6411's zero-jargon-and-quiet-chrome.spec.ts).
 *
 * Every learner page, signed out and signed in, and the open Account menu, step list and concept
 * sheet: no banned words from src/copy/bannedJargon.json ("system" tier everywhere, "chrome" tier
 * outside [data-course-content]); exactly one header with at most 3 controls besides the logo on
 * app/lesson pages when signed in (5 on public pages when signed in, 4 when signed out); no email or
 * name in the header; no links into /dev.
 */
import { HISTORY_COPY, PROGRESS_COPY } from "../src/copy/progress";
import { CONCEPT_SHEET, LESSON_PAGE } from "../src/copy/lesson";
import { expect, firstLessonIds, lessonPath, resetLearner, test, type E2EFixtures } from "./fixtures";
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

/** Public pages a signed-out visitor can open (other routes send them to sign in). */
const SIGNED_OUT_PAGES = ["/", "/lessons", "/login", "/privacy", "/terms"] as const;

interface AppPage {
  path: string;
  heading: string;
  /** Visible once the page has finished loading (whatever the outcome), so the scan sees it settled. */
  settled: (page: Page) => Locator;
  /** What a signed-in learner must see once loaded; checked after the scans. */
  content: (page: Page) => Locator;
}

const firstHeading = (page: Page) => page.locator("h1").first();

const SIGNED_IN_PAGES: readonly AppPage[] = [
  {
    path: "/",
    heading: "",
    settled: (page) => page.locator("#try-a-lesson"),
    content: (page) => page.locator("#try-a-lesson"),
  },
  {
    path: "/lessons",
    heading: "",
    settled: (page) => page.locator("#class-1"),
    content: (page) => page.locator("#class-7"),
  },
  {
    path: "/learn",
    heading: "Lessons",
    settled: (page) => page.getByTestId("resume-card"),
    content: (page) => page.getByTestId("lesson-row").first(),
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
    // Signed in, the learner sees their history (or its empty state), never a sign-in prompt.
    content: (page) =>
      page.locator("#main-content").getByRole("link", { name: HISTORY_COPY.progressLink, exact: true }),
  },
  { path: "/privacy", heading: "", settled: firstHeading, content: firstHeading },
  { path: "/terms", heading: "", settled: firstHeading, content: firstHeading },
];

/** Loading states that must be gone before a scan, so the scan sees the settled page. */
async function expectSettled(page: Page): Promise<void> {
  await expect(page.getByTestId("lessons-loading")).toHaveCount(0);
  for (const loading of [PROGRESS_COPY.loading, HISTORY_COPY.loading, LESSON_PAGE.opening]) {
    await expect(page.getByRole("status").filter({ hasText: loading })).toHaveCount(0);
  }
}

/** Scans the page with the Account menu open, then closes it with Escape. */
async function scanWithAccountMenu(page: Page, label: string): Promise<void> {
  await openAccountMenu(page);
  await expectNoJargon(page, `${label} + Account menu`);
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

test.describe("zero jargon and quiet chrome", () => {
  test("signed-out pages use plain words and a quiet header", async ({ page }) => {
    for (const path of SIGNED_OUT_PAGES) {
      await test.step(path, async () => {
        const res = await page.goto(path);
        expect(res?.status(), `${path} status`).toBe(200);
        await expect(page.locator("h1").first()).toBeVisible();
        await expectQuietHeader(page, { signedIn: false, label: `signed out ${path}` });
        await expectNoJargon(page, `signed out ${path}`);
      });
    }
  });

  for (const app of SIGNED_IN_PAGES) {
    test(`signed in ${app.path} uses plain words, with and without the Account menu`, async ({
      signedInPage,
    }) => {
      resetLearner();
      const res = await signedInPage.goto(app.path);
      expect(res?.status(), `${app.path} status`).toBe(200);
      if (app.heading) {
        await expect(signedInPage.getByRole("heading", { level: 1, name: app.heading })).toBeVisible();
      }
      await expect(app.settled(signedInPage).first()).toBeVisible();
      await expectSettled(signedInPage);
      await expectQuietHeader(signedInPage, { signedIn: true, label: `signed in ${app.path}` });
      await expectNoJargon(signedInPage, `signed in ${app.path}`);
      await scanWithAccountMenu(signedInPage, `signed in ${app.path}`);
      await expect(app.content(signedInPage), `${app.path} content for a signed-in learner`).toBeVisible();
    });
  }

  test("a lesson, its step list and a concept sheet use plain words", async ({ signedInPage }) => {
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

    await test.step("step list", async () => {
      await stepPill.click();
      const popover = signedInPage.getByTestId("step-popover");
      await expect(popover).toBeVisible();
      await expect(stepPill).toHaveAttribute("aria-expanded", "true");
      await expectNoJargon(signedInPage, "lesson + step list");
      await expectNoDevLinks(signedInPage, "lesson + step list");
      await signedInPage.keyboard.press("Escape");
      await expect(popover).toHaveCount(0);
    });

    await test.step("concept sheet", async () => {
      await (await firstTermChip(signedInPage)).click();
      const sheet = signedInPage.getByTestId("concept-sheet");
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole("status").filter({ hasText: CONCEPT_SHEET.loading })).toHaveCount(0);
      await expect(sheet.getByRole("alert")).toHaveCount(0);
      await expectNoJargon(signedInPage, "lesson + concept sheet");
      await expectNoDevLinks(signedInPage, "lesson + concept sheet");
      await signedInPage.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
    });

    await test.step("Account menu", async () => {
      await expectQuietHeader(signedInPage, { signedIn: true, label: "lesson after a few steps" });
      await scanWithAccountMenu(signedInPage, "lesson");
    });
  });
});
