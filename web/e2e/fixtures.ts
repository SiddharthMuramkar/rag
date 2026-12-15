import { DatabaseSync } from "node:sqlite";
import {
  expect,
  test as base,
  type APIRequestContext,
  type Locator,
  type Page,
  type Response,
} from "@playwright/test";

export const BACKEND_URL = process.env.PLAYWRIGHT_BACKEND_URL ?? "http://127.0.0.1:8000";
export const WEB_URL = process.env.PLAYWRIGHT_WEB_URL ?? "http://127.0.0.1:3000";
export const SIGNED_IN_URL = process.env.PLAYWRIGHT_SIGNED_IN_URL ?? "http://127.0.0.1:3001";

export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 768, height: 1024 },
  mobile: { width: 390, height: 844 },
} as const;

export const COURSES = [
  { slug: "accounting", title: "Accounting" },
  { slug: "statistics", title: "Statistics" },
  { slug: "foundations-of-finance", title: "Foundations of Finance" },
  { slug: "corporate-finance", title: "Corporate Finance" },
  { slug: "valuation", title: "Valuation" },
  { slug: "investment-philosophies", title: "Investment Philosophies" },
  { slug: "corporate-life-cycle", title: "The Corporate Life Cycle" },
] as const;

export const LESSON_1 = "acc-01-financial-statements-overview";
export const LESSON_1_TITLE = "First Look: What Accounting Actually Records";
export const LESSON_1_URL = `/learn/accounting?lesson=${LESSON_1}`;
export const LESSON_2 = "acc-02-cash-vs-profit";
export const LESSON_2_TITLE = "Cash vs. Profit: Why Bank Cash and Profit Disagree";
export const LESSON_3 = "acc-03-income-statement";
export const STEP_TITLES = [
  "Why Accountants Are Historians",
  "Three Plain Questions: Own, Owe, Made",
  "The Three Financial Scorecards",
  "Read Coca-Cola's First Real Filing",
] as const;

export const SLIDER_LESSON = "fin-05-equity-and-option-basics";
export const SLIDER_LESSON_URL = `/learn/foundations-of-finance?lesson=${SLIDER_LESSON}`;
export const SLIDER_STEP_TITLE = "Dividend Discount Intuition";

export const JOURNEY_API = "/api/rag/api/course/journey";
export const PROGRESS_API = "/api/rag/api/course/progress";
export const PREFERENCES_API = "/api/rag/api/course/preferences";
export const GRADE_API = "/api/rag/api/course/assessment/grade";
export const TURN_PATH = /\/api\/rag\/api\/course\/lessons\/([^/]+)\/turn$/;

export const REACT_WARNING_RE =
  /Hydration|hydrat|did not match|same key|Each child in a list|validateDOMNesting|cannot appear as a descendant|cannot be a descendant|In HTML, .* cannot be a child/i;

export type ResponseAllowMatcher = RegExp | ((res: Response) => boolean);

export interface PageDiagnostics {
  pageErrors: string[];
  consoleErrors: string[];
  reactWarnings: string[];
  badResponses: string[];
  allowResponse: (matcher: ResponseAllowMatcher) => void;
  clear: () => void;
}

export type RectBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * Attaches strict browser diagnostics to any Playwright Page:
 * zero pageerror, zero console.error, zero React hydration/key/nesting console.warn,
 * and zero HTTP >= 400 responses unless explicitly allowlisted for an intentional test.
 */
export function attachPageDiagnostics(
  page: Page,
  initialAllowMatchers: ResponseAllowMatcher[] = [],
): PageDiagnostics {
  const allowMatchers = initialAllowMatchers;
  const diag: PageDiagnostics = {
    pageErrors: [],
    consoleErrors: [],
    reactWarnings: [],
    badResponses: [],
    allowResponse(matcher: ResponseAllowMatcher) {
      allowMatchers.push(matcher);
    },
    clear() {
      diag.pageErrors.length = 0;
      diag.consoleErrors.length = 0;
      diag.reactWarnings.length = 0;
      diag.badResponses.length = 0;
    },
  };

  page.on("pageerror", (err) => {
    diag.pageErrors.push(`${err.message} (${page.url()})`);
  });

  page.on("console", (msg) => {
    const type = msg.type();
    const text = msg.text();
    if (type === "error") {
      diag.consoleErrors.push(`${text} (${page.url()})`);
    } else if (type === "warning" && REACT_WARNING_RE.test(text)) {
      diag.reactWarnings.push(`${text} (${page.url()})`);
    }
  });

  page.on("response", (res) => {
    if (res.status() < 400) return;
    const allowed = allowMatchers.some((matcher) =>
      typeof matcher === "function" ? matcher(res) : matcher.test(res.url()),
    );
    if (!allowed) {
      diag.badResponses.push(`${res.status()} ${res.url()}`);
    }
  });

  return diag;
}

export function assertCleanDiagnostics(diag: PageDiagnostics, contextLabel?: string) {
  const suffix = contextLabel ? ` [${contextLabel}]` : "";
  expect(diag.pageErrors, `Uncaught pageerror${suffix}:\n${diag.pageErrors.join("\n")}`).toEqual([]);
  expect(diag.consoleErrors, `console.error${suffix}:\n${diag.consoleErrors.join("\n")}`).toEqual([]);
  expect(
    diag.reactWarnings,
    `React hydration/key/DOM-nesting console.warn${suffix}:\n${diag.reactWarnings.join("\n")}`,
  ).toEqual([]);
  expect(
    diag.badResponses,
    `Unexpected HTTP >= 400 responses${suffix}:\n${diag.badResponses.join("\n")}`,
  ).toEqual([]);
}

export interface ViewportFitOptions {
  label?: string;
  checkHeader?: boolean;
  checkKatex?: boolean;
}

/**
 * Verifies visual layout integrity at the current viewport:
 * 1. Zero horizontal document overflow (`scrollWidth <= innerWidth + 1`).
 * 2. Every visible `<header>` and its visible interactive children stay within the header bounds
 *    (no right-edge clipping or wrapped controls spilling out of the bar).
 * 3. Zero KaTeX formula clipping: every visible `[data-latex]` and `.katex-display` stays within
 *    the viewport and parent card bounds, and either fits cleanly or provides horizontal scroll
 *    (`overflow-x: auto|scroll`) with `min-width: 0` rather than silent `overflow: hidden` clipping.
 */
export async function assertViewportFit(page: Page, options: ViewportFitOptions = {}) {
  const { label = page.url(), checkHeader = true, checkKatex = true } = options;

  const report = await page.evaluate(
    ({ shouldCheckHeader, shouldCheckKatex }) => {
      const root = document.documentElement;
      const body = document.body;
      const innerWidth = window.innerWidth;
      const scrollWidth = Math.max(root.scrollWidth, body ? body.scrollWidth : 0);

      const headerIssues: string[] = [];
      if (shouldCheckHeader) {
        const headers = Array.from(document.querySelectorAll("header"));
        for (const header of headers) {
          const hStyle = window.getComputedStyle(header);
          const hRect = header.getBoundingClientRect();
          if (
            hStyle.display === "none" ||
            hStyle.visibility === "hidden" ||
            hRect.width <= 0 ||
            hRect.height <= 0
          ) {
            continue;
          }
          if (hRect.right > innerWidth + 1) {
            headerIssues.push(
              `Header extends past viewport right (${Math.round(hRect.right)} > ${innerWidth})`,
            );
          }
          const controls = Array.from(header.querySelectorAll("a, button, input, select"));
          for (const control of controls) {
            if (
              control.closest(
                '[role="menu"], [role="dialog"], [role="alertdialog"], .lg-glass-popover, .lg-glass-sheet',
              )
            ) {
              continue;
            }
            const cStyle = window.getComputedStyle(control);
            if (cStyle.display === "none" || cStyle.visibility === "hidden") continue;
            const cRect = control.getBoundingClientRect();
            // Skip sr-only or collapsed elements
            if (cRect.width <= 2 || cRect.height <= 2) continue;
            const name =
              control.getAttribute("aria-label") ||
              (control.textContent ?? "").trim().slice(0, 32) ||
              control.tagName;
            if (cRect.left < hRect.left - 1) {
              headerIssues.push(
                `Header control "${name}" clipped left (${Math.round(cRect.left)} < ${Math.round(hRect.left)})`,
              );
            }
            if (cRect.right > Math.min(hRect.right, innerWidth) + 1) {
              headerIssues.push(
                `Header control "${name}" clipped right (${Math.round(cRect.right)} > ${Math.round(Math.min(hRect.right, innerWidth))})`,
              );
            }
            if (cRect.top < hRect.top - 2 || cRect.bottom > hRect.bottom + 2) {
              headerIssues.push(
                `Header control "${name}" wrapped/overflowed vertically (${Math.round(cRect.top)}..${Math.round(cRect.bottom)} vs header ${Math.round(hRect.top)}..${Math.round(hRect.bottom)})`,
              );
            }
          }
        }
      }

      const katexIssues: string[] = [];
      if (shouldCheckKatex) {
        const latexContainers = Array.from(document.querySelectorAll<HTMLElement>("[data-latex]"));
        for (const el of latexContainers) {
          const style = window.getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          if (
            style.display === "none" ||
            style.visibility === "hidden" ||
            rect.width <= 0 ||
            rect.height <= 0
          ) {
            continue;
          }
          if (rect.right > innerWidth + 1 || rect.left < -1) {
            katexIssues.push(
              `[data-latex] extends outside viewport (${Math.round(rect.left)}..${Math.round(rect.right)} vs 0..${innerWidth})`,
            );
          }
          const card = el.closest<HTMLElement>("[data-widget], [data-formula-box]");
          if (card) {
            const cardRect = card.getBoundingClientRect();
            if (cardRect.width > 0 && rect.right > cardRect.right + 1) {
              katexIssues.push(
                `[data-latex] overflows parent card right edge (${Math.round(rect.right)} > ${Math.round(cardRect.right)})`,
              );
            }
          }
          const overflows = el.scrollWidth > el.clientWidth + 2;
          const scrollable = style.overflowX === "auto" || style.overflowX === "scroll";
          if (overflows && !scrollable) {
            katexIssues.push(
              `[data-latex] clips formula without horizontal scroll (scrollWidth=${el.scrollWidth}, clientWidth=${el.clientWidth}, overflowX=${style.overflowX})`,
            );
          }
          const innerDisplay = el.querySelector<HTMLElement>(".katex-display");
          if (innerDisplay) {
            const innerStyle = window.getComputedStyle(innerDisplay);
            if (innerStyle.overflowX === "hidden") {
              katexIssues.push("Inner .katex-display inside [data-latex] has overflow-x: hidden");
            }
          }
        }

        const standaloneDisplays = Array.from(
          document.querySelectorAll<HTMLElement>(".katex-display"),
        ).filter((node) => !node.closest("[data-latex]"));
        for (const el of standaloneDisplays) {
          const style = window.getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          if (
            style.display === "none" ||
            style.visibility === "hidden" ||
            rect.width <= 0 ||
            rect.height <= 0
          ) {
            continue;
          }
          if (rect.right > innerWidth + 1) {
            katexIssues.push(
              `Markdown .katex-display extends outside viewport (${Math.round(rect.right)} > ${innerWidth})`,
            );
          }
          const overflows = el.scrollWidth > el.clientWidth + 2;
          const scrollable = style.overflowX === "auto" || style.overflowX === "scroll";
          if (overflows && !scrollable) {
            katexIssues.push(
              `Markdown .katex-display clips formula without horizontal scroll (scrollWidth=${el.scrollWidth}, clientWidth=${el.clientWidth}, overflowX=${style.overflowX})`,
            );
          }
        }
      }

      return { innerWidth, scrollWidth, headerIssues, katexIssues };
    },
    { shouldCheckHeader: checkHeader, shouldCheckKatex: checkKatex },
  );

  expect(
    report.scrollWidth,
    `Horizontal document overflow on ${label}: scrollWidth=${report.scrollWidth} > innerWidth=${report.innerWidth}`,
  ).toBeLessThanOrEqual(report.innerWidth + 1);
  expect(
    report.headerIssues,
    `Header clipping/wrapping on ${label}:\n${report.headerIssues.join("\n")}`,
  ).toEqual([]);
  expect(
    report.katexIssues,
    `KaTeX clipping/overflow on ${label}:\n${report.katexIssues.join("\n")}`,
  ).toEqual([]);
}

/**
 * Resets the offline learner ("offline-learner") in the backend's SQLite store so every journey
 * starts from a clean slate across retries, reruns, and CI shards.
 */
export async function resetOfflineLearner(
  request: APIRequestContext,
  backendUrl?: string,
) {
  const direct = Boolean(backendUrl);
  const journeyUrl = direct ? `${backendUrl}/api/course/journey` : JOURNEY_API;
  const headers = direct ? { "x-learner-id": "offline-learner" } : undefined;

  const journey = await request.get(journeyUrl, { headers });
  expect(journey.ok(), `GET ${journeyUrl} failed with ${journey.status()}`).toBe(true);
  expect(await journey.json()).toMatchObject({ persisted: true, storage_backend: "sqlite" });

  // Ordinary progress saves deliberately cannot erase a learner's progress. Reset the fixture's DB directly.
  const statePath = process.env.PLAYWRIGHT_STATE_DB;
  if (!statePath) throw new Error("Playwright SQLite state file is missing.");
  const database = new DatabaseSync(statePath);
  try {
    database.exec("PRAGMA busy_timeout = 5000");
    database.prepare("DELETE FROM learner_state WHERE learner_id = ?").run("offline-learner");
  } finally {
    database.close();
  }

  const reset = await request.get(journeyUrl, { headers });
  expect(reset.ok()).toBe(true);
  expect(await reset.json()).toMatchObject({
    persisted: true,
    journey: { mastered_lessons: 0, unlock_all_mode: false },
  });
}

// ---------------------------------------------------------------------------
// Shared DOM helpers (Option A single-row studio + cacheComponents-safe filters)
// ---------------------------------------------------------------------------

/** Visible elements matching `selector` (skips hidden Next.js cacheComponents pages). */
export function seen(page: Page, selector: string): Locator {
  return page.locator(`${selector}:visible`);
}

/** Visible element by `data-testid` (skips hidden Next.js cacheComponents pages). */
export function shown(page: Page, testId: string): Locator {
  return seen(page, `[data-testid="${testId}"]`);
}

export function thread(page: Page): Locator {
  return page.getByRole("main", { name: "Conversation" });
}

/** Primary progression inside the current lesson, which appears after the exercise on narrow screens. */
export function cta(page: Page): Locator {
  return seen(page, "[data-cta]");
}

/** Step list navigation inside the opened `LessonStepPopover`. */
export function lessonStepsNav(page: Page): Locator {
  return page.getByRole("navigation", { name: "Lesson steps" });
}

/** Waits for the single-row Lesson Studio header + breadcrumb trigger + Conversation main pane. */
export async function lessonWorkspaceReady(page: Page) {
  await expect(seen(page, "header.lg-glass-bar").first()).toBeVisible();
  await expect(shown(page, "lesson-breadcrumb-trigger")).toBeVisible();
  await expect(thread(page)).toBeVisible();
}

/** Opens the header `LessonStepPopover` (if not already open) and returns `nav[aria-label="Lesson steps"]`. */
export async function openLessonSteps(page: Page): Promise<Locator> {
  const trigger = shown(page, "lesson-step-trigger");
  await expect(trigger).toBeVisible();
  if ((await trigger.getAttribute("aria-expanded")) !== "true") {
    await trigger.click();
  }
  const nav = lessonStepsNav(page);
  await expect(nav).toBeVisible();
  return nav;
}

/** Closes `LessonStepPopover` via Escape if currently expanded. */
export async function closeLessonSteps(page: Page) {
  const trigger = shown(page, "lesson-step-trigger");
  if ((await trigger.count()) > 0 && (await trigger.getAttribute("aria-expanded")) === "true") {
    await page.keyboard.press("Escape");
    await expect(lessonStepsNav(page)).toHaveCount(0);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
  }
}

/**
 * Enforces Option A single-row 52px Liquid Glass studio chrome:
 * - Visible `header.lg-glass-bar` height is in `[48, 56]` px.
 * - `#main-content` starts immediately beneath the header (`y <= header.y + header.height + 4`),
 *   proving Row 2 `LessonFlowRail` is permanently gone.
 */
export async function assertSingleRowChrome(page: Page, label?: string) {
  const suffix = label ? ` (${label})` : "";
  const header = seen(page, "header.lg-glass-bar").first();
  await expect(header, `Expected visible header.lg-glass-bar${suffix}`).toBeVisible();
  const main = seen(page, "#main-content").first();
  await expect(main, `Expected visible #main-content${suffix}`).toBeVisible();

  const headerBox = await header.boundingBox();
  const mainBox = await main.boundingBox();
  expect(headerBox, `Missing header bounding box${suffix}`).not.toBeNull();
  expect(mainBox, `Missing #main-content bounding box${suffix}`).not.toBeNull();

  expect(
    headerBox!.height,
    `Expected single-row 52px header height >= 48px${suffix}, got ${headerBox!.height}`,
  ).toBeGreaterThanOrEqual(48);
  expect(
    headerBox!.height,
    `Expected single-row 52px header height <= 56px${suffix}, got ${headerBox!.height}`,
  ).toBeLessThanOrEqual(56);
  expect(
    mainBox!.y,
    `Expected #main-content immediately below single-row header${suffix} (main.y=${mainBox!.y}, header.bottom=${headerBox!.y + headerBox!.height})`,
  ).toBeLessThanOrEqual(headerBox!.y + headerBox!.height + 4);
}

/** Asserts that two bounding boxes are non-null and do not overlap (> 1px tolerance). */
export function assertNoOverlap(boxA: RectBox | null, boxB: RectBox | null, label: string) {
  expect(boxA, `Missing first bounding box for overlap check (${label})`).not.toBeNull();
  expect(boxB, `Missing second bounding box for overlap check (${label})`).not.toBeNull();
  const a = boxA!;
  const b = boxB!;
  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  const overlaps = overlapX > 1 && overlapY > 1;
  expect(
    overlaps,
    `Expected zero overlap for ${label}, got overlapX=${overlapX.toFixed(1)}px, overlapY=${overlapY.toFixed(1)}px (A=${JSON.stringify(a)}, B=${JSON.stringify(b)})`,
  ).toBe(false);
}

export function journeyList(page: Page): Locator {
  return page.getByRole("list", { name: "Courses in order" });
}

/** Waits until the server's journey has hydrated onto `/learn`. */
export async function journeyReady(page: Page): Promise<Locator> {
  const courses = journeyList(page);
  await expect(courses).toHaveAttribute("data-journey", "ready");
  return courses;
}

/** Waits until the active tutor turn finishes streaming (`data-busy="false"` on Conversation). */
export async function settled(page: Page) {
  await expect(thread(page)).toHaveAttribute("data-busy", "false");
}

export async function completeLessonWarmup(page: Page) {
  const warmup = seen(page, '[data-widget="PredictCheckCard"]');
  const submit = warmup.getByRole("button", { name: /submit warm-up/i });
  await expect(submit).toBeVisible();
  for (const question of await warmup.getByRole("group").all()) {
    await question.getByRole("button").first().click();
  }
  await submit.click();
  await settled(page);
}

/** Switches Light/Dark theme via the header ThemeToggle button and verifies html class + data-theme. */
export async function switchTheme(page: Page, theme: "light" | "dark") {
  const toggle = page.getByRole("button", { name: "Dark mode" }).first();
  await expect(toggle).toBeVisible();
  const wantDark = theme === "dark";
  const htmlIsDark = await page.evaluate(
    () =>
      document.documentElement.classList.contains("dark") ||
      document.documentElement.dataset.theme === "dark",
  );
  await expect(toggle).toHaveAttribute("aria-pressed", String(htmlIsDark));
  await expect(async () => {
    const currentlyDark = (await toggle.getAttribute("aria-pressed")) === "true";
    if (currentlyDark !== wantDark) {
      await toggle.click();
    }
    await expect(toggle).toHaveAttribute("aria-pressed", String(wantDark), { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  if (wantDark) {
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  } else {
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
  }
  // Wait for any color/background CSS transitions triggered by the theme flip to settle
  // so subsequent contrast/optical inspections never sample mid-interpolation frames.
  await page.waitForFunction(
    () => document.getAnimations().every(
      (animation) => !(animation instanceof CSSTransition) || animation.playState !== "running",
    ),
    undefined,
    { timeout: 4_000 },
  );
}

// ---------------------------------------------------------------------------
// Extended Playwright `test` fixture with automatic strict diagnostics
// ---------------------------------------------------------------------------

type DiagnosticsFixtures = {
  _allowMatchers: ResponseAllowMatcher[];
  allowResponse: (matcher: ResponseAllowMatcher) => void;
};

export const test = base.extend<DiagnosticsFixtures>({
  _allowMatchers: async ({ browserName }, provide) => {
    void browserName;
    await provide([]);
  },
  allowResponse: async ({ _allowMatchers }, provide) => {
    await provide((matcher: ResponseAllowMatcher) => {
      _allowMatchers.push(matcher);
    });
  },
  page: async ({ page, _allowMatchers }, provide) => {
    const diag = attachPageDiagnostics(page, _allowMatchers);
    await provide(page);
    assertCleanDiagnostics(diag);
  },
});

export { expect };
