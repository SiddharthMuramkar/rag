/**
 * Responsive layout matrix for the signed-in pages: desktop, laptop (1280x800), tablet, mobile (390x844), and
 * compact phone (320x568), each in light and dark. public-pages.spec.ts covers the public ones.
 *
 * - No page scrolls sideways: /learn, a lesson, /value, /value/full, /notebook (all 3 tabs), /test/{id}, /history.
 * - The header is one row, 48-58px tall, flush with the top; #main-content starts right under it;
 *   nothing is drawn over it, before or after scrolling.
 * - A lesson's widget sits beside its words, or above them on a phone, and the question box is always on screen.
 *
 * The theme is picked in the Account menu on /learn while the device asks for the opposite, so the
 * saved choice wins everywhere.
 */
import { HISTORY } from "../src/copy/history";
import { NOTEBOOK } from "../src/copy/notebook";
import { PLAYER } from "../src/copy/player";
import { VALUE } from "../src/copy/value";
import { WORKBOOK } from "../src/copy/workbook";
import {
  assertNoHorizontalOverflow,
  expect,
  expectStep,
  lessonPath,
  orderedLessons,
  resetLearner,
  test,
  URLS,
  VIEWPORTS,
  type E2EFixtures,
} from "./fixtures";
import {
  assertHeaderLayout,
  assertLessonLayout,
  chooseThemeFromAccountMenu,
  expectTheme,
  fontsSettled,
  type Theme,
} from "./helpers/layout";

type Page = E2EFixtures["signedInPage"];
const MATRIX_VIEWPORTS = {
  desktop: VIEWPORTS.desktop,
  laptop: { width: 1280, height: 800 },
  tablet: VIEWPORTS.tablet,
  mobile: VIEWPORTS.mobile,
} as const;
type ViewportName = keyof typeof MATRIX_VIEWPORTS;

interface Route {
  path: string;
  /** Waits until the page has its real content, so widths are measured on the final layout. */
  ready: (page: Page) => Promise<void>;
  /** Content checks that run after the layout checks. */
  content?: (page: Page) => Promise<void>;
  lesson?: boolean;
}

const VIEWPORT_NAMES = Object.keys(MATRIX_VIEWPORTS) as ViewportName[];
const THEMES: readonly Theme[] = ["light", "dark"];

async function valueIsReady(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { level: 1, name: VALUE.title })).toBeVisible();
  await expect(page.locator(".value-picture .scene, .ask").first()).toBeVisible();
}

function firstLessonWithTest(): string {
  const lesson = orderedLessons().find((entry) => entry.hasTest);
  if (!lesson) throw new Error("No lesson in content/ ends with a short test.");
  return lesson.sessionId;
}

function signedInRoutes(lessonId: string, assessmentId: string): Route[] {
  return [
    {
      path: "/learn",
      ready: async (page) => {
        await expect(page.getByTestId("journey-primary-cta")).toBeVisible();
        await expect(page.getByTestId("journey-hero")).toBeVisible();
        await expect(page.locator('[data-testid^="journey-course-"]')).toHaveCount(7);
      },
    },
    {
      path: lessonPath(lessonId),
      lesson: true,
      ready: async (page) => {
        await expectStep(page, lessonId, 1);
        await expect(page.getByRole("region", { name: PLAYER.picture, exact: true })).toBeVisible();
      },
    },
    { path: "/value", ready: valueIsReady },
    { path: "/value/full", ready: async (page) => expect(page.getByRole("heading", { level: 1, name: WORKBOOK.title })).toBeVisible() },
    {
      path: "/notebook",
      ready: async (page) => {
        await expect(page.getByRole("heading", { level: 1, name: NOTEBOOK.title })).toBeVisible();
        await expect(page.getByTestId("saved-widgets-empty")).toBeVisible();
      },
    },
    {
      path: "/notebook?tab=formulas",
      ready: async (page) => {
        await expect(page.getByRole("heading", { level: 1, name: NOTEBOOK.title })).toBeVisible();
        await expect(page.getByTestId("formula-vault-empty")).toBeVisible();
      },
    },
    {
      path: "/notebook?tab=review",
      ready: async (page) => {
        await expect(page.getByRole("heading", { level: 1, name: NOTEBOOK.title })).toBeVisible();
        await expect(page.getByRole("region", { name: "What you know" })).toBeVisible();
      },
    },
    {
      path: `/test/${encodeURIComponent(assessmentId)}`,
      ready: async (page) => {
        await expect(page.getByTestId("test-question").first()).toBeVisible();
      },
    },
    {
      path: "/history",
      ready: async (page) => {
        await expect(page.getByRole("heading", { level: 1, name: HISTORY.title })).toBeVisible();
        await expect(page.locator("#main-content").getByRole("link", { name: HISTORY.now })).toBeVisible();
      },
      content: async (page) => expect(page.getByText(HISTORY.empty)).toBeVisible(),
    },
  ];
}

/** Fresh learner, every lesson unlocked, and one short test opened through the signed BFF. */
async function openShortTest(page: Page, sessionId: string): Promise<string> {
  resetLearner();
  const unlock = await page.request.put(`${URLS.signedIn}/api/bff/api/curriculum/preferences`, {
    data: { unlock_all: true },
  });
  expect(unlock.status(), `unlock all lessons: ${await unlock.text()}`).toBe(200);

  const created = await page.request.post(`${URLS.signedIn}/api/bff/api/assessment/create`, {
    data: { session_id: sessionId, resume_existing: true },
  });
  expect(created.status(), `open the short test for ${sessionId}: ${await created.text()}`).toBe(200);
  const body: unknown = await created.json();
  const id =
    typeof body === "object" && body !== null && "assessment_id" in body ? body.assessment_id : null;
  if (typeof id !== "string" || id === "") {
    throw new Error(`Test create returned no assessment_id: ${JSON.stringify(body).slice(0, 300)}`);
  }
  return id;
}

async function checkRoute(page: Page, route: Route, theme: Theme, label: string): Promise<void> {
  const res = await page.goto(route.path);
  expect(res?.status(), `${label}: HTTP status`).toBe(200);
  await route.ready(page);
  await expectTheme(page, theme);
  await fontsSettled(page);
  await assertNoHorizontalOverflow(page, label);
  await assertHeaderLayout(page, label);
  if (route.lesson) await assertLessonLayout(page, label);
  if (route.content) await route.content(page);
}

function opposite(theme: Theme): Theme {
  return theme === "dark" ? "light" : "dark";
}

test.describe("responsive layout matrix", () => {
  for (const viewportName of VIEWPORT_NAMES) {
    const viewport = MATRIX_VIEWPORTS[viewportName];
    const size = `${viewport.width}x${viewport.height}`;

    for (const theme of THEMES) {
      test(`signed-in pages fit at ${viewportName} ${size} in ${theme}`, async ({ signedInPage }) => {
        const lessonId = firstLessonWithTest();
        const assessmentId = await openShortTest(signedInPage, lessonId);
        await signedInPage.setViewportSize(viewport);
        await signedInPage.emulateMedia({ colorScheme: opposite(theme) });

        const [journey, ...rest] = signedInRoutes(lessonId, assessmentId);
        await signedInPage.goto(journey.path);
        await journey.ready(signedInPage);
        await expectTheme(signedInPage, opposite(theme));
        await chooseThemeFromAccountMenu(signedInPage, theme);

        for (const route of [journey, ...rest]) {
          await checkRoute(signedInPage, route, theme, `${route.path} (${viewportName} ${theme})`);
        }
      });
    }
  }

  for (const theme of THEMES) {
    test(`core learner routes fit a 320x568 phone in ${theme}`, async ({ signedInPage }) => {
      const lessonId = firstLessonWithTest();
      const assessmentId = await openShortTest(signedInPage, lessonId);
      await signedInPage.setViewportSize({ width: 320, height: 568 });
      await signedInPage.emulateMedia({ colorScheme: opposite(theme) });
      await signedInPage.goto("/learn");
      await expect(signedInPage.getByTestId("journey-primary-cta")).toBeVisible();
      await chooseThemeFromAccountMenu(signedInPage, theme);
      const compactRoutes: Route[] = [
        ...signedInRoutes(lessonId, assessmentId).filter((r) =>
          ["/learn", lessonPath(lessonId), "/notebook", "/notebook?tab=formulas", "/notebook?tab=review", "/value"].includes(r.path),
        ),
        { path: "/value?step=4", ready: valueIsReady },
        { path: "/value?own=1", ready: valueIsReady },
      ];
      for (const route of compactRoutes) {
        await checkRoute(signedInPage, route, theme, `${route.path} (320x568 ${theme})`);
      }
    });
  }
});
