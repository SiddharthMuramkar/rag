/**
 * Responsive layout matrix: desktop, tablet and mobile, each in light and dark.
 *
 * - No page scrolls sideways: /, /lessons, /login, /privacy, /terms (signed out) and /, /lessons,
 *   /learn, a lesson, /progress, /test/{id}, /history (signed in).
 * - The header is one row, 48-56px tall, flush with the top; #main-content starts right under it;
 *   nothing is drawn over it, before or after scrolling.
 * - The lesson stacks below lg (conversation, picture, actions) without clipping the composer,
 *   and sits side by side at desktop width.
 *
 * Signed out, the theme follows the device (emulateMedia). Signed in, it is picked in the
 * Account menu while the device asks for the opposite, so the saved choice must win on every page.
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
      await expect(page.locator("#hero-heading")).toBeVisible();
      await expect(page.locator("#try-a-lesson")).toBeVisible();
      await expect(page.locator("#try-a-lesson").getByRole("slider", { name: "Discount Rate (%)" })).toBeVisible();
    },
  },
  {
    path: "/lessons",
    ready: async (page) => {
      await expect(page.getByRole("heading", { level: 1, name: /163 lessons/i })).toBeVisible();
      await expect(page.locator("#class-1")).toBeVisible();
      await expect(page.locator("#class-7")).toBeVisible();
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
        await expect(page.getByTestId("resume-card")).toBeVisible();
        await expect(page.getByTestId("class-section").first()).toBeVisible();
      },
    },
    {
      path: "/",
      ready: async (page) => {
        await expect(page.locator("#hero-heading")).toBeVisible();
        await expect(page.locator("#try-a-lesson")).toBeVisible();
        await expect(page.getByRole("banner").getByRole("link", { name: "Continue learning", exact: true })).toBeVisible();
      },
    },
    {
      path: "/lessons",
      ready: async (page) => {
        await expect(page.getByRole("heading", { level: 1, name: /163 lessons/i })).toBeVisible();
        await expect(page.locator("#class-1")).toBeVisible();
        await expect(page.locator("#class-7")).toBeVisible();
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
      // Layout is measured once the history request settles (any outcome); the learner must
      // then see their history, not a sign-in prompt.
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

        const [lessons, ...rest] = signedInRoutes(lessonId, assessmentId);
        await signedInPage.goto(lessons.path);
        await lessons.ready(signedInPage);
        await expectTheme(signedInPage, opposite(theme));
        await chooseThemeFromAccountMenu(signedInPage, theme);

        for (const route of [lessons, ...rest]) {
          await checkRoute(signedInPage, route, theme, `${route.path} (${viewportName} ${theme})`);
        }
      });
    }
  }

  for (const theme of THEMES) {
    test(`public storefront and catalog reflow cleanly at 320x568 in ${theme}`, async ({ page, signedInPage }) => {
      const compactPhone = { width: 320, height: 568 };
      const publicRoutes = SIGNED_OUT_ROUTES.filter((route) => route.path === "/" || route.path === "/lessons");

      await page.setViewportSize(compactPhone);
      await page.emulateMedia({ colorScheme: theme });
      for (const route of publicRoutes) {
        await checkRoute(page, route, theme, `signed-out ${route.path} (320x568 ${theme})`);
      }

      await signedInPage.setViewportSize(compactPhone);
      await signedInPage.emulateMedia({ colorScheme: opposite(theme) });
      await signedInPage.goto("/");
      await publicRoutes[0].ready(signedInPage);
      await chooseThemeFromAccountMenu(signedInPage, theme);
      for (const route of publicRoutes) {
        await checkRoute(signedInPage, route, theme, `signed-in ${route.path} (320x568 ${theme})`);
      }
    });
  }
});
