/**
 * Mobile/touch accessibility & A2UI surface isolation checks at 375x812 and 390x844 across
 * `/progress`, `/map`, and `/dev/widgets`:
 * - Zero horizontal overflow (`scrollWidth <= clientWidth + 2`) at top and after scrolling.
 * - Touch-friendly primary interactive controls (WCAG 2.5.8 >= 24px or spacing exception,
 *   never clipped outside the viewport right edge).
 * - Zero console errors, uncaught page errors, React hydration warnings, or HTTP 5xx responses.
 * - Zero banned jargon (`bannedJargon.json`) in visible DOM text & ARIA attributes
 *   (full page on `/progress` & `/map`; every rendered A2UI visual surface on `/dev/widgets`).
 */
import {
  CHROME_TIERS,
  COURSE_CONTENT_TIERS,
  findJargon,
  formatJargonHit,
} from "../src/copy/jargon";
import { MAP_COPY } from "../src/copy/map";
import { PROGRESS_COPY } from "../src/copy/progress";
import { expect, resetLearner, test, type E2EFixtures, type Locator } from "./fixtures";
import { expectNoJargon } from "./helpers/chrome";
import { fontsSettled } from "./helpers/layout";

type Page = E2EFixtures["signedInPage"];

const MOBILE_VIEWPORTS = [
  { name: "375x812", width: 375, height: 812 },
  { name: "390x844", width: 390, height: 844 },
] as const;

const MIN_TOUCH_TARGET_PX = 24;

const INTERACTIVE_CONTROLS_SELECTOR =
  'a[href], button, input:not([type="hidden"]), textarea, select, [role="tab"], ' +
  '[role="radio"], [role="switch"], [role^="menuitem"], [role="slider"]';

const JARGON_ATTRS = [
  "aria-label",
  "aria-description",
  "aria-valuetext",
  "aria-roledescription",
  "title",
  "placeholder",
  "alt",
] as const;

const SKIPPED_TAGS = ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"] as const;

const GAMIFICATION_OR_TIMER_RE =
  /\b(countdown|time left|seconds left|streak|streaks|badge|badges|leaderboard|leaderboards|xp)\b/i;

/** Fails if `documentElement.scrollWidth` or `body.scrollWidth` exceeds `clientWidth + 2`. */
async function assertMobileNoOverflow(page: Page, label: string): Promise<void> {
  const report = await page.evaluate(() => {
    const clientWidth = document.documentElement.clientWidth;
    const scrollWidth = Math.max(
      document.documentElement.scrollWidth,
      document.body ? document.body.scrollWidth : 0,
    );
    const offenders: string[] = [];
    if (scrollWidth > clientWidth + 2) {
      for (const el of Array.from(document.body.querySelectorAll("*"))) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.right > clientWidth + 2) {
          const id = el.id ? `#${el.id}` : "";
          const cls =
            typeof el.className === "string" && el.className.trim()
              ? `.${el.className.trim().split(/\s+/).slice(0, 3).join(".")}`
              : "";
          offenders.push(
            `${el.tagName.toLowerCase()}${id}${cls} right=${Math.round(rect.right)}/${clientWidth}`,
          );
          if (offenders.length >= 6) break;
        }
      }
    }
    return { clientWidth, scrollWidth, offenders };
  });

  expect(
    report.scrollWidth,
    `${label}: horizontal overflow scrollWidth=${report.scrollWidth} > clientWidth+2 (${report.clientWidth + 2})\n${report.offenders.join("\n")}`,
  ).toBeLessThanOrEqual(report.clientWidth + 2);
}

interface TouchAuditReport {
  checkedCount: number;
  undersized: string[];
  clipped: string[];
}

/**
 * Audits visible, enabled interactive controls inside `scope` for WCAG 2.5.8 touch target size
 * (>= 24x24 CSS px or 24px spacing exception) and ensures none clip past the viewport edge.
 */
async function assertTouchFriendlyControls(scope: Locator, label: string): Promise<void> {
  await expect(scope, `${label}: scope visible`).toBeVisible();
  const report: TouchAuditReport = await scope.evaluate(
    (root, { selector, min }) => {
      const clientWidth = document.documentElement.clientWidth;
      const isTarget = (el: Element): el is HTMLElement => {
        if (!(el instanceof HTMLElement)) return false;
        if (el.matches(":disabled") || el.getAttribute("aria-disabled") === "true") return false;
        const style = window.getComputedStyle(el);
        if (style.visibility === "hidden" || style.display === "none") return false;
        if (el.getClientRects().length === 0) return false;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 1 && rect.height <= 1) return false;
        // WCAG 2.5.8 inline sentence link exception
        return !(style.display === "inline" && el.closest("p, li"));
      };

      const everyTarget = Array.from(document.querySelectorAll(selector)).filter(isTarget);
      const inScope = everyTarget.filter((el) => root === el || root.contains(el));
      const undersized: string[] = [];
      const clipped: string[] = [];

      for (const el of inScope) {
        const rect = el.getBoundingClientRect();
        const name = (el.getAttribute("aria-label") ?? el.textContent ?? el.tagName)
          .trim()
          .replace(/\s+/g, " ")
          .slice(0, 48);

        // Skip controls intentionally living inside an internal horizontal scroll container
        // (e.g. responsive data table wrapper) when checking viewport clipping.
        const inScrollContainer = (() => {
          for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
            const ox = window.getComputedStyle(p).overflowX;
            if ((ox === "auto" || ox === "scroll") && p.scrollWidth > p.clientWidth + 2) {
              return true;
            }
          }
          return false;
        })();

        if (!inScrollContainer && (rect.left < -2 || rect.right > clientWidth + 2)) {
          clipped.push(
            `${name} left=${Math.round(rect.left)} right=${Math.round(rect.right)} vw=${clientWidth}`,
          );
        }

        if (rect.width >= min && rect.height >= min) continue;
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const crowded = everyTarget.some((other) => {
          if (other === el || other.contains(el) || el.contains(other)) return false;
          const box = other.getBoundingClientRect();
          const dx = Math.max(box.left - cx, 0, cx - box.right);
          const dy = Math.max(box.top - cy, 0, cy - box.bottom);
          return Math.hypot(dx, dy) < min / 2;
        });
        if (crowded) {
          undersized.push(`${name} ${Math.round(rect.width)}x${Math.round(rect.height)}`);
        }
      }

      return { checkedCount: inScope.length, undersized, clipped };
    },
    { selector: INTERACTIVE_CONTROLS_SELECTOR, min: MIN_TOUCH_TARGET_PX },
  );

  expect(report.checkedCount, `${label}: expected at least 1 interactive control`).toBeGreaterThan(0);
  expect(
    report.undersized,
    `${label}: controls smaller than ${MIN_TOUCH_TARGET_PX}px without spacing`,
  ).toEqual([]);
  expect(report.clipped, `${label}: controls clipped outside mobile viewport`).toEqual([]);
}

/**
 * Scans every element matching `scopeSelector` for `bannedJargon.json` across visible DOM text
 * and ARIA attributes (`aria-label`, `aria-description`, `aria-valuetext`, `aria-roledescription`,
 * `title`, `placeholder`, `alt`).
 */
async function assertNoBannedJargonInScope(
  page: Page,
  scopeSelector: string,
  label: string,
): Promise<void> {
  const targets = await page.evaluate(
    ({ selector, attrs, skippedTags }) => {
      const skipped = new Set<string>(skippedTags);
      const isSkipped = (el: Element | null): boolean => {
        for (let cur = el; cur; cur = cur.parentElement) {
          if (skipped.has(cur.tagName)) return true;
        }
        return false;
      };
      const describe = (el: Element): string => {
        const tag = el.tagName.toLowerCase();
        const role = el.getAttribute("role");
        return role ? `<${tag} role="${role}">` : `<${tag}>`;
      };
      const roots = Array.from(document.querySelectorAll(selector));
      const items: Array<{ text: string; course: boolean; where: string }> = [];

      for (const root of roots) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let prev: Text | null = null;
        const runs: Array<{ text: string; parent: Element }> = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const textNode = node as Text;
          const parent = textNode.parentElement;
          if (!parent || isSkipped(parent)) {
            prev = null;
            continue;
          }
          const last = runs.at(-1);
          if (prev && last && prev.nextSibling === textNode && last.parent === parent) {
            last.text += textNode.data;
          } else {
            runs.push({ text: textNode.data, parent });
          }
          prev = textNode;
        }
        for (const run of runs) {
          if (!run.text.trim()) continue;
          items.push({
            text: run.text,
            course: run.parent.closest("[data-course-content]") !== null,
            where: `text of ${describe(run.parent)}`,
          });
        }
        for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
          if (isSkipped(el)) continue;
          const inCourse = el.closest("[data-course-content]") !== null;
          for (const attr of attrs) {
            const val = el.getAttribute(attr);
            if (val) {
              items.push({
                text: val,
                course: inCourse,
                where: `${attr} of ${describe(el)}`,
              });
            }
          }
        }
      }
      return { rootCount: roots.length, items };
    },
    { selector: scopeSelector, attrs: JARGON_ATTRS, skippedTags: SKIPPED_TAGS },
  );

  expect(targets.rootCount, `${label}: matched scope "${scopeSelector}"`).toBeGreaterThan(0);

  const hits: string[] = [];
  for (const item of targets.items) {
    const tiers = item.course ? COURSE_CONTENT_TIERS : CHROME_TIERS;
    for (const hit of findJargon(item.text, tiers)) {
      hits.push(formatJargonHit(hit, item.where));
    }
  }
  expect(hits, `${label}: banned jargon in DOM/ARIA`).toEqual([]);
}

function assertNoRuntimeOrServerErrors(
  diagnostics: E2EFixtures["signedInDiagnostics"],
  label: string,
): void {
  expect(diagnostics.pageErrors, `${label}: pageerror`).toEqual([]);
  expect(diagnostics.consoleErrors, `${label}: console.error`).toEqual([]);
  expect(diagnostics.reactWarnings, `${label}: React warnings`).toEqual([]);
  const server5xx = diagnostics.badResponses.filter((entry) => /^5\d\d\b/.test(entry));
  expect(server5xx, `${label}: HTTP 5xx responses`).toEqual([]);
  expect(diagnostics.badResponses, `${label}: HTTP >= 400 responses`).toEqual([]);
}

test.describe("mobile/touch accessibility & A2UI isolation at 375x812 and 390x844", () => {
  for (const vp of MOBILE_VIEWPORTS) {
    test(`/progress is overflow-free, touch-friendly, error-free, and jargon-free at ${vp.name}`, async ({
      signedInPage,
      signedInDiagnostics,
    }) => {
      resetLearner();
      await signedInPage.setViewportSize({ width: vp.width, height: vp.height });

      const res = await signedInPage.goto("/progress");
      expect(res?.status(), `/progress (${vp.name}) HTTP status`).toBe(200);
      await expect(
        signedInPage.getByRole("heading", { level: 1, name: PROGRESS_COPY.title }),
      ).toBeVisible();
      await expect(signedInPage.getByTestId("progress-know")).toBeVisible();
      await expect(signedInPage.getByRole("progressbar").first()).toBeVisible();
      await expect(
        signedInPage.getByRole("status").filter({ hasText: PROGRESS_COPY.loading }),
      ).toHaveCount(0);

      await fontsSettled(signedInPage);
      await assertMobileNoOverflow(signedInPage, `/progress (${vp.name}) top`);
      await signedInPage.evaluate(() => window.scrollTo({ top: 500, left: 0, behavior: "instant" }));
      await assertMobileNoOverflow(signedInPage, `/progress (${vp.name}) scrolled`);
      await signedInPage.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: "instant" }));

      await assertTouchFriendlyControls(
        signedInPage.locator("header.lg-glass-bar"),
        `/progress header (${vp.name})`,
      );
      await assertTouchFriendlyControls(
        signedInPage.locator("main#main-content"),
        `/progress main (${vp.name})`,
      );

      await expectNoJargon(signedInPage, `/progress (${vp.name})`);
      await assertNoBannedJargonInScope(signedInPage, "body", `/progress ARIA audit (${vp.name})`);

      const mainText = (await signedInPage.locator("#main-content").textContent()) ?? "";
      expect(mainText).not.toMatch(GAMIFICATION_OR_TIMER_RE);

      assertNoRuntimeOrServerErrors(signedInDiagnostics, `/progress (${vp.name})`);
    });

    test(`/map is overflow-free, touch-friendly, error-free, and jargon-free at ${vp.name}`, async ({
      signedInPage,
      signedInDiagnostics,
    }) => {
      resetLearner();
      await signedInPage.setViewportSize({ width: vp.width, height: vp.height });

      const res = await signedInPage.goto("/map");
      expect(res?.status(), `/map (${vp.name}) HTTP status`).toBe(200);
      await expect(
        signedInPage.getByRole("heading", { level: 1, name: MAP_COPY.title }),
      ).toBeVisible();
      await expect(signedInPage.getByTestId("map-summary")).toBeVisible();
      await expect(signedInPage.locator('[data-widget="ConceptMap"]')).toBeVisible();
      await expect(
        signedInPage.getByRole("status").filter({ hasText: MAP_COPY.loading }),
      ).toHaveCount(0);

      await fontsSettled(signedInPage);
      await assertMobileNoOverflow(signedInPage, `/map (${vp.name}) top`);

      // Exercise an interactive filter button on mobile and re-verify overflow remains zero.
      const weaveToggle = signedInPage
        .locator('[data-widget="ConceptMap"]')
        .getByRole("button", { name: /Cross-track weave only/i });
      await weaveToggle.click();
      await expect(weaveToggle).toHaveAttribute("aria-pressed", "true");
      await assertMobileNoOverflow(signedInPage, `/map (${vp.name}) after filter`);

      await assertTouchFriendlyControls(
        signedInPage.locator("header.lg-glass-bar"),
        `/map header (${vp.name})`,
      );
      await assertTouchFriendlyControls(
        signedInPage.locator("main#main-content"),
        `/map main (${vp.name})`,
      );

      await expectNoJargon(signedInPage, `/map (${vp.name})`);
      await assertNoBannedJargonInScope(signedInPage, "body", `/map ARIA audit (${vp.name})`);

      const mainText = (await signedInPage.locator("#main-content").textContent()) ?? "";
      expect(mainText).not.toMatch(GAMIFICATION_OR_TIMER_RE);

      assertNoRuntimeOrServerErrors(signedInDiagnostics, `/map (${vp.name})`);
    });

    test(`/dev/widgets is overflow-free, touch-friendly, error-free, and keeps rendered A2UI surfaces jargon-free at ${vp.name}`, async ({
      signedInPage,
      signedInDiagnostics,
    }) => {
      resetLearner();
      await signedInPage.setViewportSize({ width: vp.width, height: vp.height });

      const res = await signedInPage.goto("/dev/widgets");
      expect(res?.status(), `/dev/widgets (${vp.name}) HTTP status`).toBe(200);
      await expect(
        signedInPage.getByRole("heading", { level: 1, name: "Registered Teaching Widgets" }),
      ).toBeVisible();
      await expect(signedInPage.locator("#visual-primitives")).toBeVisible();

      // Wait for async fixture + live @macro hydration to settle before measuring layout.
      await expect(signedInPage.getByText("Loading widget registry fixtures...")).toHaveCount(0);
      await expect(signedInPage.getByText("Loading live server @macros...")).toHaveCount(0);

      const visualSurfaces = signedInPage.locator("[data-visual-surface-id]");
      const surfaceCount = await visualSurfaces.count();
      expect(
        surfaceCount,
        `/dev/widgets (${vp.name}): expected >= 5 rendered A2UI visual surfaces`,
      ).toBeGreaterThanOrEqual(5);

      await fontsSettled(signedInPage);
      await assertMobileNoOverflow(signedInPage, `/dev/widgets (${vp.name}) top`);

      // Switch chart mode and toggle a visual control on mobile to ensure touch responsiveness
      // and zero post-interaction horizontal overflow.
      const waterfallBtn = signedInPage
        .getByRole("group", { name: "Chart display mode" })
        .getByRole("button", { name: "Waterfall" });
      await waterfallBtn.click();
      await expect(waterfallBtn).toHaveAttribute("aria-pressed", "true");
      await assertMobileNoOverflow(signedInPage, `/dev/widgets (${vp.name}) after chart switch`);

      await assertTouchFriendlyControls(
        signedInPage.locator("header.lg-glass-bar"),
        `/dev/widgets header (${vp.name})`,
      );
      await assertTouchFriendlyControls(
        signedInPage.locator("#visual-primitives"),
        `/dev/widgets A2UI primitives showcase (${vp.name})`,
      );

      // Every learner-facing rendered A2UI surface on /dev/widgets must have zero banned jargon
      // across visible DOM text and ARIA attributes, and zero timer/gamification leaks.
      await assertNoBannedJargonInScope(
        signedInPage,
        "[data-visual-surface-id]",
        `/dev/widgets A2UI visual surfaces (${vp.name})`,
      );
      const surfacesText = await visualSurfaces.evaluateAll((els) =>
        els.map((el) => el.textContent ?? "").join("\n"),
      );
      expect(surfacesText).not.toMatch(GAMIFICATION_OR_TIMER_RE);

      assertNoRuntimeOrServerErrors(signedInDiagnostics, `/dev/widgets (${vp.name})`);
    });
  }
});
