/**
 * Shared Playwright fixtures for Diversified e2e specs. Import `test` and `expect` from here,
 * never from @playwright/test, so every page gets strict diagnostics.
 *
 * Fixture callbacks are named `provide` (not `use`) so eslint-plugin-react-hooks does not mistake
 * them for React's `use` hook.
 */
import { test as base, type Page } from "@playwright/test";

import {
  assertCleanDiagnostics,
  attachPageDiagnostics,
  type PageDiagnostics,
} from "./support/diagnostics";
import { requireEnv, type E2EUrls } from "./support/env";

export { expect } from "@playwright/test";
export type { APIRequestContext, BrowserContext, Locator, Page, Response } from "@playwright/test";
export {
  REACT_WARNING_RE,
  assertCleanDiagnostics,
  assertNoHorizontalOverflow,
  attachPageDiagnostics,
  type DiagnosticsOptions,
  type PageDiagnostics,
  type ResponseAllowMatcher,
} from "./support/diagnostics";
export { CONTENT_TABLES, resetLearner, type ResetLearnerResult } from "./support/learnerDb";
export {
  firstLessonIds,
  lessonPath,
  orderedLessons,
  type ContentLesson,
} from "./support/content";
export {
  activeCheck,
  createAttempt,
  expectedChoice,
  fetchAttempt,
  fetchLessonState,
  itemAnswerKey,
  passingCheckAnswer,
  signedInBffUrl,
  WRONG_WRITTEN_ANSWER,
  wrongGroup,
  wrongNumber,
  type AnswerMode,
  type CheckAnswer,
  type ItemAnswerKey,
} from "./support/answers";
export { advanceOneStep, isLessonTurn, passCurrentCheck, passEveryStep } from "./support/lessonFlow";
export { answerQuestion, assessmentIdFromUrl, completeTest } from "./support/testFlow";

/** Resolved server URLs, published by playwright.config.ts (ports are configurable). */
export const URLS: E2EUrls = {
  backend: requireEnv("PLAYWRIGHT_BACKEND_URL"),
  web: requireEnv("PLAYWRIGHT_WEB_URL"),
  signedIn: requireEnv("PLAYWRIGHT_SIGNED_IN_URL"),
};

export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 768, height: 1024 },
  mobile: { width: 390, height: 844 },
} as const;

export interface E2EFixtures {
  /**
   * Option: assert clean diagnostics for `page` and `signedInPage` when the test ends.
   * Opt out per file/describe with `test.use({ autoAssertDiagnostics: false })`,
   * or per test with `diagnostics.optOut()`.
   */
  autoAssertDiagnostics: boolean;
  /** Diagnostics for the default `page` (signed-out server, baseURL = URLS.web). */
  diagnostics: PageDiagnostics;
  /** A page in its own browser context bound to the signed-in server (baseURL = URLS.signedIn). */
  signedInPage: Page;
  /** Diagnostics for `signedInPage`. */
  signedInDiagnostics: PageDiagnostics;
}

const DIAGNOSTICS = new WeakMap<Page, PageDiagnostics>();

function diagnosticsFor(page: Page): PageDiagnostics {
  const diag = DIAGNOSTICS.get(page);
  if (!diag) throw new Error("No diagnostics attached to this page.");
  return diag;
}

export const test = base.extend<E2EFixtures>({
  autoAssertDiagnostics: [true, { option: true }],

  page: async ({ page, autoAssertDiagnostics }, provide) => {
    const diag = attachPageDiagnostics(page);
    DIAGNOSTICS.set(page, diag);
    await provide(page);
    if (autoAssertDiagnostics && !diag.optedOut) assertCleanDiagnostics(diag, "page");
  },

  diagnostics: async ({ page }, provide) => {
    await provide(diagnosticsFor(page));
  },

  signedInPage: async ({ browser, autoAssertDiagnostics }, provide) => {
    const context = await browser.newContext({
      baseURL: URLS.signedIn,
      viewport: VIEWPORTS.desktop,
    });
    const page = await context.newPage();
    const diag = attachPageDiagnostics(page);
    DIAGNOSTICS.set(page, diag);
    await provide(page);
    await context.close();
    if (autoAssertDiagnostics && !diag.optedOut) assertCleanDiagnostics(diag, "signedInPage");
  },

  signedInDiagnostics: async ({ signedInPage }, provide) => {
    await provide(diagnosticsFor(signedInPage));
  },
});
