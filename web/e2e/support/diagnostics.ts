import { expect, type Page, type Response } from "@playwright/test";

/** React hydration / list-key / DOM-nesting warnings (dev builds warn, prod builds console.error). */
export const REACT_WARNING_RE =
  /Hydration|hydrat|did not match|same key|Each child in a list|validateDOMNesting|cannot appear as a descendant|cannot be a descendant|In HTML, .* cannot be a child/i;

/** A URL regex or a predicate; matching HTTP >= 400 responses are treated as intentional. */
export type ResponseAllowMatcher = RegExp | ((res: Response) => boolean);

export interface DiagnosticsOptions {
  /** Response matchers that are expected to be >= 400 for this page. */
  allowResponses?: ResponseAllowMatcher[];
}

export interface PageDiagnostics {
  pageErrors: string[];
  consoleErrors: string[];
  reactWarnings: string[];
  badResponses: string[];
  /** Allowlist an intentional HTTP >= 400 response for the rest of the test. */
  allowResponse: (matcher: ResponseAllowMatcher) => void;
  /** Forget everything collected so far (e.g. after an intentional failure). */
  clear: () => void;
  /** Skip the automatic end-of-test assertion in the e2e fixtures for this page. */
  optOut: () => void;
  readonly optedOut: boolean;
}

/**
 * Collects page errors, console errors, React hydration/key/nesting warnings, and unexpected
 * HTTP >= 400 responses for one Page.
 */
export function attachPageDiagnostics(page: Page, opts: DiagnosticsOptions = {}): PageDiagnostics {
  const allowMatchers: ResponseAllowMatcher[] = [...(opts.allowResponses ?? [])];
  let optedOut = false;
  const diag: PageDiagnostics = {
    pageErrors: [],
    consoleErrors: [],
    reactWarnings: [],
    badResponses: [],
    allowResponse(matcher) {
      allowMatchers.push(matcher);
    },
    clear() {
      diag.pageErrors.length = 0;
      diag.consoleErrors.length = 0;
      diag.reactWarnings.length = 0;
      diag.badResponses.length = 0;
    },
    optOut() {
      optedOut = true;
    },
    get optedOut() {
      return optedOut;
    },
  };

  page.on("pageerror", (err) => {
    diag.pageErrors.push(`${err.message} (${page.url()})`);
  });
  page.on("console", (msg) => {
    const text = msg.text();
    if (msg.type() === "error") {
      diag.consoleErrors.push(`${text} (${page.url()}) ${msg.location().url}`);
    } else if (msg.type() === "warning" && REACT_WARNING_RE.test(text)) {
      diag.reactWarnings.push(`${text} (${page.url()})`);
    }
  });
  page.on("response", (res) => {
    if (res.status() < 400) return;
    const allowed = allowMatchers.some((matcher) =>
      typeof matcher === "function" ? matcher(res) : matcher.test(res.url()),
    );
    if (!allowed) diag.badResponses.push(`${res.status()} ${res.request().method()} ${res.url()}`);
  });
  return diag;
}

export function assertCleanDiagnostics(diag: PageDiagnostics, label: string): void {
  const at = ` [${label}]`;
  expect(diag.pageErrors, `Uncaught page errors${at}:\n${diag.pageErrors.join("\n")}`).toEqual([]);
  expect(diag.consoleErrors, `console.error${at}:\n${diag.consoleErrors.join("\n")}`).toEqual([]);
  expect(
    diag.reactWarnings,
    `React hydration/key/DOM-nesting warnings${at}:\n${diag.reactWarnings.join("\n")}`,
  ).toEqual([]);
  expect(
    diag.badResponses,
    `Unexpected HTTP >= 400 responses${at}:\n${diag.badResponses.join("\n")}`,
  ).toEqual([]);
}

/** Fails when the document scrolls sideways at the current viewport; names the widest offenders. */
export async function assertNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const report = await page.evaluate(() => {
    const innerWidth = window.innerWidth;
    const scrollWidth = Math.max(
      document.documentElement.scrollWidth,
      document.body ? document.body.scrollWidth : 0,
    );
    const offenders: string[] = [];
    if (scrollWidth > innerWidth + 1) {
      for (const el of Array.from(document.body.querySelectorAll("*"))) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.right > innerWidth + 1) {
          const id = el.id ? `#${el.id}` : "";
          const cls = typeof el.className === "string" && el.className.trim()
            ? `.${el.className.trim().split(/\s+/).slice(0, 3).join(".")}`
            : "";
          offenders.push(`${el.tagName.toLowerCase()}${id}${cls} right=${Math.round(rect.right)}`);
          if (offenders.length >= 5) break;
        }
      }
    }
    return { innerWidth, scrollWidth, offenders };
  });
  expect(
    report.scrollWidth,
    `Horizontal overflow on ${label}: scrollWidth=${report.scrollWidth} > innerWidth=${report.innerWidth}\n${report.offenders.join("\n")}`,
  ).toBeLessThanOrEqual(report.innerWidth + 1);
}
