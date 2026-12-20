/**
 * Adversarial Desktop (1440x900) + Mobile (375x812) Playwright & Accessibility suite for
 * Diversified v2:
 *   - /map (Concept Map filters, empty-filter state, ?concept= reload persistence)
 *   - /progress (Concept Map summary, Decision Briefs, Refresh Queue, WhatYouKnow reload persistence)
 *   - /dev/widgets (all 7 live server @macro previews, Wire Envelopes mode, live POST preview
 *     control mutation, 5 ChartSeries modes, invalid surface error card)
 *   - /learn/session.7_00_class_overview Beat 2 live Concept Map mount (desktop split + mobile Visual tab)
 *
 * Every flow asserts:
 *   - Zero horizontal overflow (scrollWidth <= clientWidth + 2)
 *   - Zero uncaught pageerror, console.error, React warnings, or failed 5xx / unexpected >= 400
 *     network requests (enforced automatically by ./fixtures signedInPage diagnostics)
 *   - Zero bannedJargon.json leaks in rendered DOM text AND aria-label/title/placeholder/aria-valuetext
 *   - Zero nested interactive elements inside <button> (e.g. non-interactive Abbrev tooltips)
 *   - Zero NaN/Infinity coordinates in SVG graphics
 *   - Keyboard focus reachability & visible :focus-visible styling on interactive controls
 */
import { DatabaseSync } from "node:sqlite";

import {
  CHROME_TIERS,
  COURSE_CONTENT_TIERS,
  findJargon,
  formatJargonHit,
} from "../src/copy/jargon";
import { INITIAL_MACRO_NAMES } from "../src/components/visuals/catalog";
import { OFFLINE_MOCK_USER } from "../src/lib/auth/config";
import {
  assertNoHorizontalOverflow,
  expect,
  lessonPath,
  resetLearner,
  test,
  URLS,
  type Page,
} from "./fixtures";
import { expectNoJargon, expectQuietHeader } from "./helpers/chrome";
import { passStepAndContinue } from "./helpers/lesson";
import { requireEnv } from "./support/env";

const ADVERSARIAL_VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 375, height: 812 },
] as const;

const GAMIFICATION_RE =
  /\b(streak|streaks|badge|badges|points|leaderboard|leaderboards|countdown|xp)\b/i;
const RAW_ID_RE =
  /\b(track|module|session|lesson|obj|beat|concept|item|asmt|lab|brief)\.[a-z0-9][a-z0-9_]+\b/;

const JARGON_ATTRIBUTES = [
  "aria-label",
  "title",
  "placeholder",
  "alt",
  "aria-description",
  "aria-valuetext",
] as const;

function withE2eDb(run: (db: DatabaseSync) => void): void {
  const dbPath = requireEnv("PLAYWRIGHT_DATABASE_PATH");
  const db = new DatabaseSync(dbPath, { timeout: 5_000, enableForeignKeyConstraints: true });
  try {
    db.exec("BEGIN IMMEDIATE");
    try {
      run(db);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  } finally {
    db.close();
  }
}

async function assertStrictNoOverflow(page: Page, label: string): Promise<void> {
  await assertNoHorizontalOverflow(page, label);
  const report = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const viewport = doc.clientWidth;
    const offenders: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      // Ignore elements inside intentionally scrollable containers (tables, code blocks).
      let clippedOrScrollableAncestor = false;
      for (let p = el.parentElement; p && p !== body; p = p.parentElement) {
        const ps = getComputedStyle(p);
        if (
          ps.overflowX === "auto" ||
          ps.overflowX === "scroll" ||
          ps.overflowX === "hidden" ||
          ps.overflowX === "clip"
        ) {
          clippedOrScrollableAncestor = true;
          break;
        }
      }
      if (clippedOrScrollableAncestor) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.right > viewport + 2) {
        offenders.push(
          `<${el.tagName.toLowerCase()} class="${(el.className?.toString() ?? "").slice(0, 60)}"> right=${Math.round(rect.right)} > ${viewport}`,
        );
      }
    }
    return {
      docScrollWidth: doc.scrollWidth,
      docClientWidth: doc.clientWidth,
      bodyScrollWidth: body.scrollWidth,
      offenders: offenders.slice(0, 8),
    };
  });

  expect(
    report.docScrollWidth,
    `${label}: documentElement overflow (${report.docScrollWidth} > ${report.docClientWidth + 2}). Offenders: ${report.offenders.join("; ")}`,
  ).toBeLessThanOrEqual(report.docClientWidth + 2);
  expect(
    report.bodyScrollWidth,
    `${label}: body overflow (${report.bodyScrollWidth} > ${report.docClientWidth + 2}). Offenders: ${report.offenders.join("; ")}`,
  ).toBeLessThanOrEqual(report.docClientWidth + 2);
}

/**
 * Scans rendered text AND ARIA/tooltip attributes inside every element matching `rootSelector`
 * directly against `bannedJargon.json` (plus gamification & raw ID checks).
 */
async function assertZeroBannedJargonInRoot(
  page: Page,
  rootSelector: string,
  label: string,
): Promise<void> {
  const targets = await page.evaluate(
    ({ selector, attrs }) => {
      const roots = Array.from(document.querySelectorAll(selector));
      const skipped = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"]);
      const isSkipped = (el: Element | null): boolean => {
        for (let node = el; node; node = node.parentElement) {
          if (skipped.has(node.tagName)) return true;
        }
        return false;
      };
      const out: Array<{ text: string; course: boolean; where: string }> = [];
      for (const root of roots) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const textNode = node as Text;
          const parent = textNode.parentElement;
          if (!parent || isSkipped(parent)) continue;
          const text = textNode.data.trim();
          if (!text) continue;
          out.push({
            text,
            course: parent.closest("[data-course-content]") !== null,
            where: `text of <${parent.tagName.toLowerCase()}>`,
          });
        }
        for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
          if (isSkipped(el)) continue;
          for (const attr of attrs) {
            const val = el.getAttribute(attr);
            if (val && val.trim()) {
              out.push({
                text: val,
                course: el.closest("[data-course-content]") !== null,
                where: `${attr} of <${el.tagName.toLowerCase()}>`,
              });
            }
          }
        }
      }
      return out;
    },
    { selector: rootSelector, attrs: JARGON_ATTRIBUTES },
  );

  expect(targets.length, `${label}: expected rendered text/attrs in ${rootSelector}`).toBeGreaterThan(
    0,
  );

  const hits: string[] = [];
  for (const target of targets) {
    const tiers = target.course ? COURSE_CONTENT_TIERS : CHROME_TIERS;
    for (const hit of findJargon(target.text, tiers)) {
      hits.push(formatJargonHit(hit, target.where));
    }
    if (GAMIFICATION_RE.test(target.text)) {
      hits.push(`[gamification] "${target.text.slice(0, 80)}" (${target.where})`);
    }
    if (RAW_ID_RE.test(target.text)) {
      hits.push(`[raw-id] "${target.text.slice(0, 80)}" (${target.where})`);
    }
  }
  expect(hits, `${label}: banned jargon / raw ID / gamification leaks`).toEqual([]);
}

async function assertNoNestedInteractiveInButtons(
  page: Page,
  rootSelector: string,
  label: string,
): Promise<void> {
  const violations = await page.evaluate((selector) => {
    const bad: string[] = [];
    for (const root of Array.from(document.querySelectorAll(selector))) {
      for (const btn of Array.from(root.querySelectorAll("button"))) {
        const nested = btn.querySelectorAll(
          'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        if (nested.length > 0) {
          bad.push(
            `button "${(btn.textContent ?? "").trim().slice(0, 40)}" contains ${nested.length} nested focusable(s)`,
          );
        }
      }
    }
    return bad;
  }, rootSelector);

  expect(violations, `${label}: nested interactive elements inside <button>`).toEqual([]);
}

async function assertZeroBrokenSvgNumbers(
  page: Page,
  rootSelector: string,
  label: string,
): Promise<void> {
  const violations = await page.evaluate((selector) => {
    const bad: string[] = [];
    const attrs = ["d", "x", "y", "width", "height", "x1", "x2", "y1", "y2", "cx", "cy", "points", "viewBox"];
    for (const root of Array.from(document.querySelectorAll(selector))) {
      for (const svg of Array.from(root.querySelectorAll("svg"))) {
        const text = svg.textContent ?? "";
        if (/\b(NaN|Infinity)\b/.test(text)) {
          bad.push(`svg text contains NaN/Infinity: "${text.slice(0, 60)}"`);
        }
        for (const el of [svg, ...Array.from(svg.querySelectorAll("*"))]) {
          for (const attr of attrs) {
            const val = el.getAttribute(attr);
            if (val && /\b(NaN|Infinity)\b/.test(val)) {
              bad.push(`<${el.tagName}> ${attr}="${val.slice(0, 60)}"`);
            }
          }
        }
      }
    }
    return bad;
  }, rootSelector);

  expect(violations, `${label}: invalid NaN/Infinity SVG values`).toEqual([]);
}

/**
 * Presses real Tab keys starting from `#main-content` to verify keyboard reachability AND
 * visible `:focus-visible` styling (outline or box-shadow) on at least `minControls` controls.
 */
async function assertKeyboardTabReachabilityAndVisibleFocus(
  page: Page,
  label: string,
  minControls = 3,
  maxTabs = 14,
): Promise<void> {
  const main = page.locator("#main-content");
  await main.focus();
  await expect(main).toBeFocused();

  const visited: string[] = [];
  const missingFocusStyle: string[] = [];

  for (let i = 0; i < maxTabs && visited.length < minControls; i += 1) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const mainEl = document.querySelector("#main-content");
      if (!mainEl || !mainEl.contains(el)) return null;
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const outlineWidth = Number.parseFloat(style.outlineWidth || "0");
      const hasOutline = style.outlineStyle !== "none" && outlineWidth >= 1;
      const hasBoxShadow = style.boxShadow !== "none" && style.boxShadow.trim() !== "";
      const focusVisible = el.matches(":focus-visible");
      const desc = `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 40)}"`;
      return {
        desc,
        focusVisible,
        hasVisualFocus: hasOutline || hasBoxShadow,
        width: rect.width,
        height: rect.height,
      };
    });
    if (!info) continue;
    if (!visited.includes(info.desc)) {
      visited.push(info.desc);
      expect(info.width, `${label}: focused control ${info.desc} has zero width`).toBeGreaterThan(0);
      expect(info.height, `${label}: focused control ${info.desc} has zero height`).toBeGreaterThan(
        0,
      );
      if (!info.focusVisible || !info.hasVisualFocus) {
        missingFocusStyle.push(
          `${info.desc} (focusVisible=${info.focusVisible}, hasVisualFocus=${info.hasVisualFocus})`,
        );
      }
    }
  }

  expect(
    visited.length,
    `${label}: expected at least ${minControls} Tab-reachable controls inside #main-content`,
  ).toBeGreaterThanOrEqual(minControls);
  expect(
    missingFocusStyle,
    `${label}: controls missing visible :focus-visible indicator`,
  ).toEqual([]);
}

function seedLearnerProgressAndBriefs(): void {
  withE2eDb((db) => {
    db.prepare(
      `INSERT OR IGNORE INTO users (user_id, email, display_name, created_at, updated_at)
       VALUES (?, ?, ?, '2026-03-01T10:00:00Z', '2026-03-01T10:00:00Z')`,
    ).run(OFFLINE_MOCK_USER.id, OFFLINE_MOCK_USER.email, "Alex Learner");

    db.prepare(
      `INSERT OR REPLACE INTO anchor_companies (user_id, ticker, selected_at, updated_at)
       VALUES (?, 'COST', '2026-03-01T10:00:00Z', '2026-03-01T10:00:00Z')`,
    ).run(OFFLINE_MOCK_USER.id);

    // Insert Lab 1.2 before Lab 1.1 to assert deterministic chronological sorting across reloads.
    db.prepare(
      `INSERT INTO decision_briefs (
        brief_id, user_id, lab_id, class_number, ticker, peer_ticker,
        verdict_json, evidence_pills_json, falsifier, trap_outcomes_json,
        revision_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 0, ?, ?)`,
    ).run(
      "brief.adv_cost_1_2",
      OFFLINE_MOCK_USER.id,
      "lab.1_2",
      1,
      "COST",
      "XOM",
      JSON.stringify({
        primary_call: "Safe Cushion",
        secondary_call: "Watchlist",
        is_baseline_snapshot: false,
      }),
      JSON.stringify([
        {
          label: "All-In Coverage",
          computed_path: "/computed/all_in_coverage",
          formatted_value: "28.4x",
        },
        {
          label: "Adjusted ROIC",
          computed_path: "/computed/adjusted_roic",
          formatted_value: "24.1%",
        },
      ]),
      "Operating margin falling below 2.5% for two straight quarters.",
      "2026-03-15T10:00:00Z",
      "2026-03-15T10:00:00Z",
    );

    db.prepare(
      `INSERT INTO decision_briefs (
        brief_id, user_id, lab_id, class_number, ticker, peer_ticker,
        verdict_json, evidence_pills_json, falsifier, trap_outcomes_json,
        revision_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 0, ?, ?)`,
    ).run(
      "brief.adv_cost_1_1",
      OFFLINE_MOCK_USER.id,
      "lab.1_1",
      1,
      "COST",
      "NVDA",
      JSON.stringify({
        primary_call: "Cash-Backed",
        secondary_call: null,
        is_baseline_snapshot: false,
      }),
      JSON.stringify([
        {
          label: "Operating Cash Flow",
          computed_path: "/computed/ocf",
          formatted_value: "$11.3B",
        },
        {
          label: "Cash Conversion",
          computed_path: "/computed/cash_conversion",
          formatted_value: "1.54x",
        },
      ]),
      "Operating cash flow dropping below net income for a full fiscal year.",
      "2026-03-01T10:00:00Z",
      "2026-03-01T10:00:00Z",
    );

    db.prepare(
      `INSERT INTO mastery (
        user_id, concept_id, level, confidence, last_seen, decay_due_at, evidence_count, review_stage
      ) VALUES (?, ?, 'solid', 0.94, '2026-04-01T10:00:00Z', '2099-01-01T00:00:00Z', 4, 2)
      ON CONFLICT(user_id, concept_id) DO UPDATE SET
        level = excluded.level,
        confidence = excluded.confidence,
        last_seen = excluded.last_seen,
        decay_due_at = excluded.decay_due_at,
        evidence_count = excluded.evidence_count,
        review_stage = excluded.review_stage`,
    ).run(OFFLINE_MOCK_USER.id, "concept.accounting_identity");

    db.prepare(
      `INSERT INTO mastery (
        user_id, concept_id, level, confidence, last_seen, decay_due_at, evidence_count, review_stage
      ) VALUES (?, ?, 'solid', 0.86, '2026-03-01T10:00:00Z', '2025-01-01T00:00:00Z', 3, 0)
      ON CONFLICT(user_id, concept_id) DO UPDATE SET
        level = excluded.level,
        confidence = excluded.confidence,
        last_seen = excluded.last_seen,
        decay_due_at = excluded.decay_due_at,
        evidence_count = excluded.evidence_count,
        review_stage = excluded.review_stage`,
    ).run(OFFLINE_MOCK_USER.id, "concept.income_statement");
  });
}

test.describe("Adversarial v2 frontend & a11y audit (desktop 1440x900 + mobile 375x812)", () => {
  for (const vp of ADVERSARIAL_VIEWPORTS) {
    test(`/map (${vp.name} ${vp.width}x${vp.height}): zero overflow, zero jargon, focus visibility, plain-English empty state, and ?concept reload restoration`, async ({
      signedInPage: page,
    }) => {
      resetLearner();
      await page.setViewportSize({ width: vp.width, height: vp.height });

      await page.goto("/map");
      const mapWidget = page.locator('[data-widget="ConceptMap"]');
      await expect(mapWidget).toBeVisible();
      await expect(page.getByTestId("map-summary")).toContainText("76");

      await assertStrictNoOverflow(page, `/map initial (${vp.name})`);
      await expectQuietHeader(page, { signedIn: true, label: `/map (${vp.name})` });
      await expectNoJargon(page, `/map (${vp.name})`);
      await assertZeroBannedJargonInRoot(page, "body", `/map (${vp.name})`);
      await assertNoNestedInteractiveInButtons(page, "body", `/map (${vp.name})`);
      await assertZeroBrokenSvgNumbers(page, "body", `/map (${vp.name})`);

      // Skip link reaches #main-content, and interactive controls have visible keyboard focus.
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("#main-content")).toBeFocused();
      await assertKeyboardTabReachabilityAndVisibleFocus(page, `/map (${vp.name})`, 4);

      // Empty filter state uses plain English ("full concept map"), never developer jargon ("DAG").
      const statusGroup = mapWidget.getByRole("group", { name: "Mastery status filter" });
      await statusGroup.getByRole("button", { name: "Solid", exact: true }).click();
      await expect(mapWidget).toContainText("Showing 0 of 76");
      await expect(mapWidget).toContainText("full concept map");
      await expect(mapWidget).not.toContainText(/\bDAG\b/);
      await assertStrictNoOverflow(page, `/map empty filter (${vp.name})`);

      // Query-parameter concept selection survives full page reload cleanly.
      await page.goto("/map?concept=concept.income_statement");
      await expect(mapWidget).toBeVisible();
      const inspector = mapWidget.getByRole("complementary", {
        name: "Selected concept details",
      });
      await expect(inspector).toContainText("Income Statement");
      await assertStrictNoOverflow(page, `/map?concept (${vp.name})`);

      await page.reload();
      await expect(mapWidget).toBeVisible();
      expect(page.url()).toContain("/map?concept=concept.income_statement");
      await expect(inspector).toContainText("Income Statement");
      await assertStrictNoOverflow(page, `/map?concept after reload (${vp.name})`);
      await expectNoJargon(page, `/map?concept after reload (${vp.name})`);
    });

    test(`/progress (${vp.name} ${vp.width}x${vp.height}): zero overflow, zero jargon, accordion keyboard focus, and reload persistence`, async ({
      signedInPage: page,
    }) => {
      resetLearner();
      seedLearnerProgressAndBriefs();
      await page.setViewportSize({ width: vp.width, height: vp.height });

      await page.goto("/progress");
      const briefsSection = page.getByTestId("progress-decision-briefs");
      const refreshSection = page.getByTestId("progress-refresh");
      const mapSummary = page.getByTestId("progress-concept-map-summary");

      await expect(mapSummary).toContainText("76");
      await expect(briefsSection).toContainText("COST");
      await expect(briefsSection.getByTestId("decision-brief-card")).toHaveCount(2);
      await expect(briefsSection.getByTestId("decision-brief-card").nth(0)).toContainText(
        "Lab 1.1: Follow the Cash",
      );
      await expect(briefsSection.getByTestId("decision-brief-card").nth(1)).toContainText(
        "Lab 1.2: First-Pass Stock Screen",
      );
      await expect(refreshSection).toContainText("Income Statement");

      await assertStrictNoOverflow(page, `/progress initial (${vp.name})`);
      await expectQuietHeader(page, { signedIn: true, label: `/progress (${vp.name})` });
      await expectNoJargon(page, `/progress (${vp.name})`);
      await assertZeroBannedJargonInRoot(page, "body", `/progress (${vp.name})`);
      await assertNoNestedInteractiveInButtons(page, "body", `/progress (${vp.name})`);

      // Keyboard reachability + visible focus on links & expandable WhatYouKnow <summary>.
      await assertKeyboardTabReachabilityAndVisibleFocus(page, `/progress (${vp.name})`, 4);

      // Started Course 1 starts open -> Enter collapses it -> Enter re-expands it.
      const firstDetails = page.locator("details").first();
      const firstSummary = firstDetails.locator("> summary");
      await expect(firstDetails).toHaveAttribute("open", "");
      await firstSummary.focus();
      await page.keyboard.press("Enter");
      await expect(firstDetails).not.toHaveAttribute("open");
      await page.keyboard.press("Enter");
      await expect(firstDetails).toHaveAttribute("open", "");

      // Unstarted Course 2 starts closed -> Enter expands it cleanly without overflow or jargon.
      const secondDetails = page.locator("details").nth(1);
      const secondSummary = secondDetails.locator("> summary");
      await expect(secondDetails).not.toHaveAttribute("open");
      await secondSummary.focus();
      await page.keyboard.press("Enter");
      await expect(secondDetails).toHaveAttribute("open", "");
      await assertStrictNoOverflow(page, `/progress expanded accordion (${vp.name})`);
      await assertZeroBannedJargonInRoot(page, "body", `/progress expanded (${vp.name})`);

      // Reload persistence restores exact Anchor Company, chronological briefs, and refresh queue.
      await page.reload();
      await expect(briefsSection).toContainText("COST");
      await expect(briefsSection.getByTestId("decision-brief-card")).toHaveCount(2);
      await expect(briefsSection.getByTestId("decision-brief-card").nth(0)).toContainText(
        "Lab 1.1: Follow the Cash",
      );
      await expect(briefsSection.getByTestId("decision-brief-card").nth(1)).toContainText(
        "Lab 1.2: First-Pass Stock Screen",
      );
      await expect(refreshSection).toContainText("Income Statement");
      await assertStrictNoOverflow(page, `/progress after reload (${vp.name})`);
      await expectNoJargon(page, `/progress after reload (${vp.name})`);
    });

    test(`/dev/widgets (${vp.name} ${vp.width}x${vp.height}): all 7 live @macro previews, Wire Envelopes, live POST recompute, 5 SVG chart modes, zero overflow & zero visual jargon`, async ({
      signedInPage: page,
    }) => {
      resetLearner();
      await page.setViewportSize({ width: vp.width, height: vp.height });

      await page.goto("/dev/widgets");
      const visualsSection = page.locator("#visual-primitives");
      await expect(visualsSection).toBeVisible();

      // Wait for live server @macro catalog hydration.
      const firstMacroCard = visualsSection.locator('[data-server-macro="clinic_scenario"]');
      await expect(firstMacroCard).toBeVisible();
      await expect(firstMacroCard.locator("[data-visual-surface-id]")).toBeVisible();

      // Full-page zero horizontal overflow across all v2 primitives AND legacy gallery chrome.
      await assertStrictNoOverflow(page, `/dev/widgets initial (${vp.name})`);

      // Sweep all 5 pure SVG ChartSeries modes.
      const chartModeGroup = visualsSection.getByRole("group", { name: "Chart display mode" });
      for (const modeLabel of ["Grouped", "Waterfall", "Diverging", "Timeline", "Line curve"]) {
        await chartModeGroup.getByRole("button", { name: modeLabel, exact: true }).click();
        await assertStrictNoOverflow(page, `/dev/widgets chart ${modeLabel} (${vp.name})`);
        await assertZeroBrokenSvgNumbers(
          page,
          '#visual-primitives [data-visual-primitive="ChartSeries"]',
          `/dev/widgets chart ${modeLabel} (${vp.name})`,
        );
      }

      // Deliberate invalid A2UI surface renders learner-safe alert with zero jargon.
      const invalidAlert = visualsSection.locator('[role="alert"][data-visual-error]');
      await expect(invalidAlert).toHaveCount(1);
      await expect(invalidAlert).toContainText("This visual couldn't load. Try again.");
      await assertZeroBannedJargonInRoot(
        page,
        '#visual-primitives [role="alert"][data-visual-error]',
        `/dev/widgets invalid visual alert (${vp.name})`,
      );

      // Scan all static showcase VisualRenderer surfaces for zero banned jargon & zero nested focusables.
      await assertZeroBannedJargonInRoot(
        page,
        "#visual-primitives [data-visual-surface-id]",
        `/dev/widgets showcase surfaces (${vp.name})`,
      );
      await assertNoNestedInteractiveInButtons(
        page,
        "#visual-primitives [data-visual-surface-id]",
        `/dev/widgets showcase surfaces (${vp.name})`,
      );

      // Switch through ALL 7 live server @macro previews, validating each surface.
      for (const macroName of INITIAL_MACRO_NAMES) {
        const macroBtn = visualsSection.getByRole("button", { name: macroName, exact: true });
        await macroBtn.click();
        await expect(macroBtn).toHaveAttribute("aria-pressed", "true");

        const macroCard = visualsSection.locator(`[data-server-macro="${macroName}"]`);
        const surface = macroCard.locator("[data-visual-surface-id]");
        await expect(surface).toBeVisible();
        await expect(
          macroCard.locator('[role="alert"][data-visual-error]'),
          `${macroName} must not render VisualErrorCard`,
        ).toHaveCount(0);

        const surfaceSelector = `[data-server-macro="${macroName}"] [data-visual-surface-id]`;
        await assertStrictNoOverflow(page, `/dev/widgets @macro ${macroName} (${vp.name})`);
        await assertZeroBannedJargonInRoot(
          page,
          surfaceSelector,
          `/dev/widgets @macro ${macroName} (${vp.name})`,
        );
        await assertNoNestedInteractiveInButtons(
          page,
          surfaceSelector,
          `/dev/widgets @macro ${macroName} (${vp.name})`,
        );
        await assertZeroBrokenSvgNumbers(
          page,
          surfaceSelector,
          `/dev/widgets @macro ${macroName} (${vp.name})`,
        );
      }

      // Manipulate interactive control on live `clinic_scenario` -> verify POST /preview HTTP 200.
      await visualsSection.getByRole("button", { name: "clinic_scenario", exact: true }).click();
      const clinicCard = visualsSection.locator('[data-server-macro="clinic_scenario"]');
      const clinicSlider = clinicCard.locator('input[type="range"]').first();
      await expect(clinicSlider).toBeVisible();
      const previewResponsePromise = page.waitForResponse(
        (res) =>
          res.url().includes("/api/dev/visuals/macros/clinic_scenario/preview") &&
          res.request().method() === "POST",
      );
      const maxAttr = await clinicSlider.getAttribute("max");
      const nextVal = maxAttr ?? "600";
      await clinicSlider.fill(nextVal);
      const previewRes = await previewResponsePromise;
      expect(previewRes.status(), "clinic_scenario live preview POST status").toBe(200);
      await assertStrictNoOverflow(page, `/dev/widgets clinic_scenario post-slider (${vp.name})`);

      // Toggle Wire Envelopes mode on and render All 7 macros cleanly via progressive envelopes.
      const wireGroup = visualsSection.getByRole("group", { name: "Macro wire render mode" });
      await wireGroup.getByRole("button", { name: "Wire Envelopes", exact: true }).click();
      await visualsSection
        .getByRole("button", { name: `All ${INITIAL_MACRO_NAMES.length}`, exact: true })
        .click();
      await expect(visualsSection.locator("[data-server-macro]")).toHaveCount(
        INITIAL_MACRO_NAMES.length,
      );
      await expect(
        visualsSection.locator('[data-server-macro] [role="alert"][data-visual-error]'),
      ).toHaveCount(0);
      await assertStrictNoOverflow(page, `/dev/widgets Wire Envelopes All 7 (${vp.name})`);
      await assertZeroBrokenSvgNumbers(
        page,
        "[data-server-macro] [data-visual-surface-id]",
        `/dev/widgets Wire Envelopes All 7 (${vp.name})`,
      );

      // Keyboard navigation check on interactive SegmentedControl radiogroup inside first showcase.
      const billingGroup = visualsSection
        .locator('[data-visual-surface-id="surf.dev-clinic-interactive"]')
        .getByRole("radiogroup", { name: "Billing Terms" });
      const radios = billingGroup.getByRole("radio");
      await radios.first().focus();
      await page.keyboard.press("ArrowRight");
      await expect(radios.nth(1)).toBeFocused();
      await expect(radios.nth(1)).toHaveAttribute("aria-checked", "true");
      await assertKeyboardTabReachabilityAndVisibleFocus(page, `/dev/widgets (${vp.name})`, 4);
    });

    test(`7_00 Beat 2 live Concept Map (${vp.name} ${vp.width}x${vp.height}): live mastery mount, zero overflow, zero jargon, focus visibility`, async ({
      signedInPage: page,
    }) => {
      resetLearner();
      await page.setViewportSize({ width: vp.width, height: vp.height });

      const unlock = await page.request.put(`${URLS.signedIn}/api/bff/api/curriculum/preferences`, {
        data: { unlock_all: true },
      });
      expect(unlock.status()).toBe(200);

      withE2eDb((db) => {
        db.prepare(
          `INSERT INTO mastery (
            user_id, concept_id, level, confidence, last_seen, decay_due_at, evidence_count, review_stage
          ) VALUES (?, ?, 'solid', 0.94, '2026-04-01T10:00:00Z', '2099-01-01T00:00:00Z', 4, 2)
          ON CONFLICT(user_id, concept_id) DO UPDATE SET
            level = excluded.level,
            confidence = excluded.confidence,
            last_seen = excluded.last_seen,
            decay_due_at = excluded.decay_due_at,
            evidence_count = excluded.evidence_count,
            review_stage = excluded.review_stage`,
        ).run(OFFLINE_MOCK_USER.id, "concept.accounting_identity");
      });

      const res = await page.goto(lessonPath("session.7_00_class_overview"));
      expect(res?.status()).toBe(200);
      await expect(page.getByTestId("tutor-message").first()).toBeVisible();
      await assertStrictNoOverflow(page, `7_00 Beat 1 (${vp.name})`);

      // Advance from Beat 1 to Beat 2 where live ConceptMap mounts.
      await passStepAndContinue(page, "session.7_00_class_overview", 0);

      // On mobile (< 1024px), switch from Lesson tab to Visual tab to view mounted ConceptMap.
      if (vp.width < 1024) {
        const visualTab = page
          .getByRole("tablist", { name: "Workspace view" })
          .getByRole("tab", { name: "Visual" });
        await expect(visualTab).toBeVisible();
        await visualTab.click();
        await expect(visualTab).toHaveAttribute("aria-selected", "true");
      }

      const mapWidget = page.locator('[data-widget="ConceptMap"]');
      await expect(mapWidget).toBeVisible();
      await expect(mapWidget).toContainText("76 concepts · 67 cross-track links");

      // Confirm live seeded mastery is reflected (not static fixture props).
      const statusGroup = mapWidget.getByRole("group", { name: "Mastery status filter" });
      await statusGroup.getByRole("button", { name: "Solid", exact: true }).click();
      await expect(mapWidget).toContainText("Showing 1 of 76");
      await expect(mapWidget).toContainText("The Accounting Identity");

      await assertStrictNoOverflow(page, `7_00 Beat 2 live ConceptMap (${vp.name})`);
      await expectNoJargon(page, `7_00 Beat 2 live ConceptMap (${vp.name})`);
      await assertZeroBannedJargonInRoot(
        page,
        '[data-widget="ConceptMap"]',
        `7_00 Beat 2 live ConceptMap (${vp.name})`,
      );
      await assertNoNestedInteractiveInButtons(
        page,
        '[data-widget="ConceptMap"]',
        `7_00 Beat 2 live ConceptMap (${vp.name})`,
      );

      // Verify keyboard Tab reaches ConceptMap controls with visible focus indicator.
      await statusGroup.getByRole("button", { name: "Solid", exact: true }).focus();
      await page.keyboard.press("Tab");
      const focusedInfo = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el) return null;
        const style = getComputedStyle(el);
        const outlineWidth = Number.parseFloat(style.outlineWidth || "0");
        return {
          inMap: el.closest('[data-widget="ConceptMap"]') !== null,
          focusVisible: el.matches(":focus-visible"),
          hasFocusRing:
            (style.outlineStyle !== "none" && outlineWidth >= 1) ||
            (style.boxShadow !== "none" && style.boxShadow.trim() !== ""),
        };
      });
      expect(focusedInfo?.inMap, `7_00 Beat 2 (${vp.name}): Tab moves inside ConceptMap`).toBe(
        true,
      );
      expect(
        focusedInfo?.focusVisible && focusedInfo?.hasFocusRing,
        `7_00 Beat 2 (${vp.name}): ConceptMap control must show visible focus ring`,
      ).toBe(true);
    });
  }
});
