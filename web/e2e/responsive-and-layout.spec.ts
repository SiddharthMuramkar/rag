/**
 * Responsive layout matrix: desktop, tablet and mobile, each in light and dark.
 *
 * - No page scrolls sideways: /, /curriculum, /how-it-works, /login, /privacy, /terms (signed out)
 *   and /learn, /, /curriculum, /how-it-works, a lesson, /learn/beta, /progress, /test/{id},
 *   /history (signed in).
 * - The header is one row, 48-56px tall, flush with the top; #main-content starts right under it;
 *   nothing is drawn over it, before or after scrolling.
 * - The lesson sits side by side at desktop width (>= 1024px) and switches cleanly via the
 *   Lesson/Visual segmented tab switcher below 1024px without clipping the composer.
 *
 * Signed out, the theme follows the device (emulateMedia). Signed in, it is picked in the
 * Account menu on /learn while the device asks for the opposite, so the saved choice wins everywhere.
 */
import {
  assertNoHorizontalOverflow,
  expect,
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
type ViewportName = keyof typeof VIEWPORTS;

interface Route {
  path: string;
  /** Waits until the page has its real content, so widths are measured on the final layout. */
  ready: (page: Page) => Promise<void>;
  /** Content checks that run after the layout checks. */
  content?: (page: Page) => Promise<void>;
  lesson?: boolean;
}

const VIEWPORT_NAMES = Object.keys(VIEWPORTS) as ViewportName[];
const THEMES: readonly Theme[] = ["light", "dark"];

const SIGNED_OUT_ROUTES: readonly Route[] = [
  {
    path: "/",
    ready: async (page) => {
      await expect(page.locator("h1").first()).toBeVisible();
      await expect(page.getByRole("tablist", { name: "Preview chapters" })).toBeVisible();
    },
  },
  {
    path: "/curriculum",
    ready: async (page) => {
      await expect(page.getByRole("heading", { level: 1, name: /Seven courses, in order/i })).toBeVisible();
      await expect(page.getByRole("searchbox", { name: "Search courses and lesson topics" })).toBeVisible();
    },
  },
  {
    path: "/how-it-works",
    ready: async (page) => {
      await expect(
        page.getByRole("heading", { level: 1, name: /Your clinic made a profit\. Where did the cash go\?/i }),
      ).toBeVisible();
      await expect(page.getByRole("radio", { name: "This month" })).toBeVisible();
    },
  },
  {
    path: "/login",
    ready: async (page) => {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByTestId("google-logo")).toBeVisible();
    },
  },
  {
    path: "/privacy",
    ready: async (page) => {
      await expect(page.getByRole("heading", { level: 1, name: /privacy/i })).toBeVisible();
    },
  },
  {
    path: "/terms",
    ready: async (page) => {
      await expect(page.getByRole("heading", { level: 1, name: /terms/i })).toBeVisible();
    },
  },
];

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
        await expect(page.getByRole("heading", { level: 1, name: "Your course journey" })).toBeVisible();
        await expect(page.getByTestId("journey-summary")).toBeVisible();
        await expect(page.getByTestId("journey-primary-cta")).toBeVisible();
      },
    },
    {
      path: "/",
      ready: async (page) => {
        await expect(page.locator("h1").first()).toBeVisible();
        await expect(page.getByRole("tablist", { name: "Preview chapters" })).toBeVisible();
      },
    },
    {
      path: "/curriculum",
      ready: async (page) => {
        await expect(page.getByRole("heading", { level: 1, name: /Seven courses, in order/i })).toBeVisible();
        await expect(page.getByRole("searchbox", { name: "Search courses and lesson topics" })).toBeVisible();
      },
    },
    {
      path: "/how-it-works",
      ready: async (page) => {
        await expect(
          page.getByRole("heading", { level: 1, name: /Your clinic made a profit\. Where did the cash go\?/i }),
        ).toBeVisible();
        await expect(page.getByRole("radio", { name: "This month" })).toBeVisible();
      },
    },
    {
      path: lessonPath(lessonId),
      lesson: true,
      ready: async (page) => {
        await expect(page.getByTestId("chat-pane")).toBeVisible();
        await expect(page.getByTestId("tutor-message").first()).toBeVisible();
        await expect(page.getByRole("form", { name: "Ask a question" })).toBeVisible();
        await expect(page.getByTestId("step-pill")).toBeVisible();
      },
    },
    {
      path: "/learn/beta",
      ready: async (page) => {
        await expect(page.getByRole("heading", { level: 1, name: "Value a business" })).toBeVisible();
        await expect(page.getByRole("list", { name: "Valuation steps" })).toBeVisible();
      },
    },
    {
      path: "/map",
      ready: async (page) => {
        await expect(page.getByRole("heading", { level: 1, name: "Concept Map" })).toBeVisible();
        await expect(page.getByTestId("map-summary")).toBeVisible();
        await expect(page.locator('[data-widget="ConceptMap"]')).toBeVisible();
      },
    },
    {
      path: "/progress",
      ready: async (page) => {
        await expect(page.getByRole("progressbar").first()).toBeVisible();
        await expect(page.getByTestId("progress-know")).toBeVisible();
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
        const main = page.locator("#main-content");
        await expect(main.getByRole("heading", { level: 1, name: "History" })).toBeVisible();
        const settled = main
          .getByRole("link", { name: "Your progress" })
          .or(main.getByRole("link", { name: "Sign in" }))
          .or(main.getByText("We couldn't load your history."));
        await expect(settled).toBeVisible();
      },
      content: async (page) => {
        const main = page.locator("#main-content");
        await expect(main.getByText("These results are from the earlier version of the course.")).toBeVisible();
        await expect(main.getByRole("link", { name: "Your progress" })).toBeVisible();
      },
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
    const viewport = VIEWPORTS[viewportName];
    const size = `${viewport.width}x${viewport.height}`;

    for (const theme of THEMES) {
      test(`signed-out pages fit at ${viewportName} ${size} in ${theme}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme: theme });
        for (const route of SIGNED_OUT_ROUTES) {
          await checkRoute(page, route, theme, `${route.path} (${viewportName} ${theme})`);
        }
      });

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
    test(`public storefront, curriculum, how-it-works, and valuator reflow cleanly at 320x568 in ${theme}`, async ({
      page,
      signedInPage,
    }) => {
      const compactPhone = { width: 320, height: 568 };
      const publicRoutes = SIGNED_OUT_ROUTES.filter(
        (route) => route.path === "/" || route.path === "/curriculum" || route.path === "/how-it-works",
      );

      await page.setViewportSize(compactPhone);
      await page.emulateMedia({ colorScheme: theme });
      for (const route of publicRoutes) {
        await checkRoute(page, route, theme, `signed-out ${route.path} (320x568 ${theme})`);
      }

      // Switch theme on /learn (where Account menu is visible at 320px), then verify public + beta routes.
      await signedInPage.setViewportSize(compactPhone);
      await signedInPage.emulateMedia({ colorScheme: opposite(theme) });
      await signedInPage.goto("/learn");
      await expect(signedInPage.getByTestId("journey-summary")).toBeVisible();
      await chooseThemeFromAccountMenu(signedInPage, theme);

      const betaRoute: Route = {
        path: "/learn/beta",
        ready: async (p) => {
          await expect(p.getByRole("heading", { level: 1, name: "Value a business" })).toBeVisible();
        },
      };
      for (const route of [...publicRoutes, betaRoute]) {
        await checkRoute(signedInPage, route, theme, `signed-in ${route.path} (320x568 ${theme})`);
      }
    });
  }
});
