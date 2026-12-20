/**
 * Desktop (1440x900) keyboard accessibility, visible focus indicators, skip-to-main landmark,
 * track-filter keyboard controls, reload state restoration (/map & /progress), and strict
 * banned-jargon checks (visible DOM text + aria-label/title/placeholder/aria-valuetext).
 */
import { DatabaseSync } from "node:sqlite";

import bannedJargon from "../src/copy/bannedJargon.json";
import {
  CHROME_TIERS,
  COURSE_CONTENT_TIERS,
  findJargon,
  formatJargonHit,
} from "../src/copy/jargon";
import { MAP_COPY } from "../src/copy/map";
import { PROGRESS_COPY } from "../src/copy/progress";
import { OFFLINE_MOCK_USER } from "../src/lib/auth/config";
import {
  assertNoHorizontalOverflow,
  expect,
  resetLearner,
  test,
  VIEWPORTS,
  type Page,
} from "./fixtures";
import { ACCOUNT_MENU_LABEL, closeAccountMenu, openAccountMenu } from "./helpers/chrome";
import { requireEnv } from "./support/env";

test.use({ viewport: VIEWPORTS.desktop });

const JARGON_ATTRIBUTES = ["aria-label", "title", "placeholder", "aria-valuetext"] as const;
const SKIPPED_TAGS = ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"] as const;
const COURSE_CONTENT_SELECTOR = "[data-course-content]";

interface ActiveFocusSnapshot {
  key: string;
  tag: string;
  label: string;
  hasVisibleFocus: boolean;
  outlineStyle: string;
  outlineWidth: number;
  boxShadow: string;
}

interface JargonTarget {
  text: string;
  course: boolean;
  where: string;
}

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

function seedLearnerProgressFixtures(): void {
  withE2eDb((db) => {
    db.prepare(
      `INSERT OR IGNORE INTO users (user_id, email, display_name, created_at, updated_at)
       VALUES (?, ?, ?, '2026-03-01T10:00:00Z', '2026-03-01T10:00:00Z')`,
    ).run(OFFLINE_MOCK_USER.id, OFFLINE_MOCK_USER.email, "Alex Learner");

    db.prepare(
      `INSERT OR REPLACE INTO anchor_companies (user_id, ticker, selected_at, updated_at)
       VALUES (?, 'COST', '2026-03-01T10:00:00Z', '2026-03-01T10:00:00Z')`,
    ).run(OFFLINE_MOCK_USER.id);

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
      ) VALUES (?, ?, 'solid', 0.88, '2026-03-01T10:00:00Z', '2025-01-01T00:00:00Z', 3, 0)
      ON CONFLICT(user_id, concept_id) DO UPDATE SET
        level = excluded.level,
        confidence = excluded.confidence,
        last_seen = excluded.last_seen,
        decay_due_at = excluded.decay_due_at,
        evidence_count = excluded.evidence_count,
        review_stage = excluded.review_stage`,
    ).run(OFFLINE_MOCK_USER.id, "concept.income_statement");

    db.prepare(
      `INSERT OR REPLACE INTO decision_briefs (
        brief_id, user_id, lab_id, class_number, ticker, peer_ticker,
        verdict_json, evidence_pills_json, falsifier, trap_outcomes_json,
        revision_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 0, ?, ?)`,
    ).run(
      "brief.a11y_cost_1_1",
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
        { label: "Operating Cash Flow", computed_path: "/computed/ocf", formatted_value: "$11.3B" },
        { label: "Cash Conversion", computed_path: "/computed/cash_conversion", formatted_value: "1.54x" },
      ]),
      "Operating cash flow dropping below net income for a full fiscal year.",
      "2026-03-01T10:00:00Z",
      "2026-03-01T10:00:00Z",
    );

    db.prepare(
      `INSERT OR REPLACE INTO decision_briefs (
        brief_id, user_id, lab_id, class_number, ticker, peer_ticker,
        verdict_json, evidence_pills_json, falsifier, trap_outcomes_json,
        revision_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 0, ?, ?)`,
    ).run(
      "brief.a11y_cost_1_2",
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
        { label: "All-In Coverage", computed_path: "/computed/all_in_coverage", formatted_value: "28.4x" },
        { label: "Adjusted ROIC", computed_path: "/computed/adjusted_roic", formatted_value: "24.1%" },
      ]),
      "Operating margin falling below 2.5% for two straight quarters.",
      "2026-03-15T10:00:00Z",
      "2026-03-15T10:00:00Z",
    );
  });
}

async function readActiveFocus(page: Page): Promise<ActiveFocusSnapshot> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body || el === document.documentElement) {
      return {
        key: "BODY",
        tag: el?.tagName.toLowerCase() ?? "none",
        label: "",
        hasVisibleFocus: false,
        outlineStyle: "none",
        outlineWidth: 0,
        boxShadow: "none",
      };
    }

    const style = getComputedStyle(el);
    const outlineWidth = Number.parseFloat(style.outlineWidth || "0") || 0;
    const outlineVisible =
      style.outlineStyle !== "none" &&
      outlineWidth >= 1 &&
      style.outlineColor !== "rgba(0, 0, 0, 0)" &&
      style.outlineColor !== "transparent";
    const boxShadowVisible =
      style.boxShadow !== "none" &&
      style.boxShadow.trim().length > 0 &&
      !style.boxShadow.includes("rgba(0, 0, 0, 0) 0px 0px 0px 0px");

    const pathParts: string[] = [];
    let cursor: Element | null = el;
    for (let depth = 0; depth < 6 && cursor && cursor !== document.body; depth += 1) {
      const parent: Element | null = cursor.parentElement;
      const index = parent ? Array.from(parent.children).indexOf(cursor) : 0;
      pathParts.push(`${cursor.tagName.toLowerCase()}[${index}]`);
      cursor = parent;
    }

    const label =
      el.getAttribute("aria-label") ||
      el.getAttribute("title") ||
      el.textContent?.replace(/\s+/g, " ").trim().slice(0, 60) ||
      el.id ||
      el.tagName.toLowerCase();

    return {
      key: pathParts.reverse().join(">"),
      tag: el.tagName.toLowerCase(),
      label,
      hasVisibleFocus: outlineVisible || boxShadowVisible,
      outlineStyle: style.outlineStyle,
      outlineWidth,
      boxShadow: style.boxShadow,
    };
  });
}

/** Verifies <main id="main-content"> landmark + Skip to content link on first Tab -> Enter. */
async function expectSkipToMainLandmark(page: Page, routeLabel: string): Promise<void> {
  const main = page.locator("main#main-content");
  await expect(main, `${routeLabel}: exactly one <main id="main-content"> landmark`).toHaveCount(1);
  await expect(main, `${routeLabel}: main landmark is programmatically focusable`).toHaveAttribute(
    "tabindex",
    "-1",
  );

  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip, `${routeLabel}: first Tab focuses Skip to content`).toBeFocused();
  await expect(skip).toHaveAttribute("href", "#main-content");
  await expect(skip).toBeInViewport();
  const box = await skip.boundingBox();
  expect(box?.width ?? 0, `${routeLabel}: skip link width`).toBeGreaterThan(24);
  expect(box?.height ?? 0, `${routeLabel}: skip link height`).toBeGreaterThan(16);

  const skipFocus = await readActiveFocus(page);
  expect(
    skipFocus.hasVisibleFocus,
    `${routeLabel}: Skip to content must show a visible focus indicator (outline=${skipFocus.outlineStyle} ${skipFocus.outlineWidth}px, boxShadow=${skipFocus.boxShadow})`,
  ).toBe(true);

  await page.keyboard.press("Enter");
  await expect(main, `${routeLabel}: Enter on skip link focuses #main-content`).toBeFocused();
}

/**
 * Tabs forward and then backward with Shift+Tab, proving there is no keyboard trap and that
 * keyboard-focused controls render a visible focus indicator (:focus-visible).
 */
async function assertKeyboardTraversalWithoutTrap(
  page: Page,
  routeLabel: string,
  forwardSteps = 10,
  backwardSteps = 4,
): Promise<void> {
  const forwardVisited: ActiveFocusSnapshot[] = [];
  for (let step = 0; step < forwardSteps; step += 1) {
    await page.keyboard.press("Tab");
    const snap = await readActiveFocus(page);
    expect(snap.key, `${routeLabel}: Tab step ${step + 1} must land on a focusable control`).not.toBe("BODY");
    expect(
      snap.hasVisibleFocus,
      `${routeLabel}: focused <${snap.tag}> "${snap.label}" lacks a visible focus indicator (outline=${snap.outlineStyle} ${snap.outlineWidth}px, boxShadow=${snap.boxShadow})`,
    ).toBe(true);
    if (forwardVisited.length > 0) {
      const prev = forwardVisited[forwardVisited.length - 1];
      expect(
        snap.key,
        `${routeLabel}: keyboard trap detected on "${snap.label}" at Tab step ${step + 1}`,
      ).not.toBe(prev.key);
    }
    forwardVisited.push(snap);
  }

  const distinctForward = new Set(forwardVisited.map((entry) => entry.key));
  expect(
    distinctForward.size,
    `${routeLabel}: forward Tab sweep should reach multiple distinct controls`,
  ).toBeGreaterThanOrEqual(Math.min(4, forwardSteps));

  const backwardVisited: ActiveFocusSnapshot[] = [];
  let prevKey = forwardVisited[forwardVisited.length - 1]?.key ?? "";
  for (let step = 0; step < backwardSteps; step += 1) {
    await page.keyboard.press("Shift+Tab");
    const snap = await readActiveFocus(page);
    expect(snap.key, `${routeLabel}: Shift+Tab step ${step + 1} must land on a focusable control`).not.toBe(
      "BODY",
    );
    expect(
      snap.hasVisibleFocus,
      `${routeLabel}: Shift+Tab focused <${snap.tag}> "${snap.label}" lacks a visible focus indicator`,
    ).toBe(true);
    expect(
      snap.key,
      `${routeLabel}: reverse keyboard trap on "${snap.label}" at Shift+Tab step ${step + 1}`,
    ).not.toBe(prevKey);
    prevKey = snap.key;
    backwardVisited.push(snap);
  }

  expect(
    new Set(backwardVisited.map((entry) => entry.key)).size,
    `${routeLabel}: Shift+Tab sweep should step back cleanly across controls`,
  ).toBeGreaterThanOrEqual(Math.min(3, backwardSteps));
}

/**
 * Collects visible DOM text nodes AND aria-label / title / placeholder / aria-valuetext values
 * within `rootSelector`, flagging any violation of web/src/copy/bannedJargon.json.
 */
async function expectZeroBannedJargonInVisibleDomAndAttrs(
  page: Page,
  label: string,
  options: { rootSelector?: string; tiersMode?: "learner" | "system-only" } = {},
): Promise<void> {
  const rootSelector = options.rootSelector ?? "body";
  const tiersMode = options.tiersMode ?? "learner";

  const targets = await page.evaluate(
    ({ rootSel, courseSel, attrs, skipped }) => {
      const skippedSet = new Set<string>(skipped);
      const roots = Array.from(document.querySelectorAll(rootSel));

      const isHiddenOrSkipped = (element: Element | null): boolean => {
        for (let node = element; node; node = node.parentElement) {
          if (skippedSet.has(node.tagName)) return true;
          if (node.hasAttribute("hidden") || node.hasAttribute("inert")) return true;
          if (node.getAttribute("aria-hidden") === "true") return true;
          const style = getComputedStyle(node);
          if (style.display === "none" || style.visibility === "hidden") return true;
        }
        return false;
      };

      const describe = (element: Element): string => {
        const tag = element.tagName.toLowerCase();
        const role = element.getAttribute("role");
        return role ? `<${tag} role="${role}">` : `<${tag}>`;
      };

      const inCourse = (element: Element): boolean => element.closest(courseSel) !== null;
      const collected: JargonTarget[] = [];

      if (rootSel === "body" && document.title.trim()) {
        collected.push({ text: document.title, course: false, where: "document title" });
      }

      for (const root of roots) {
        const runs: Array<{ text: string; parent: Element }> = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let prevNode: Text | null = null;
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const textNode = node as Text;
          const parent = textNode.parentElement;
          if (!parent || isHiddenOrSkipped(parent)) {
            prevNode = null;
            continue;
          }
          const last = runs.at(-1);
          if (prevNode && last && prevNode.nextSibling === textNode && last.parent === parent) {
            last.text += textNode.data;
          } else {
            runs.push({ text: textNode.data, parent });
          }
          prevNode = textNode;
        }

        for (const run of runs) {
          if (!run.text.trim()) continue;
          collected.push({
            text: run.text,
            course: inCourse(run.parent),
            where: `visible text of ${describe(run.parent)}`,
          });
        }

        for (const element of [root, ...Array.from(root.querySelectorAll("*"))]) {
          if (isHiddenOrSkipped(element)) continue;
          for (const attr of attrs) {
            const value = element.getAttribute(attr);
            if (value && value.trim()) {
              collected.push({
                text: value,
                course: inCourse(element),
                where: `${attr} of ${describe(element)}`,
              });
            }
          }
        }
      }

      return collected;
    },
    {
      rootSel: rootSelector,
      courseSel: COURSE_CONTENT_SELECTOR,
      attrs: JARGON_ATTRIBUTES,
      skipped: SKIPPED_TAGS,
    },
  );

  expect(targets.length, `${label}: expected non-empty visible DOM scan`).toBeGreaterThan(0);

  const hits: string[] = [];
  for (const target of targets) {
    const tiers =
      tiersMode === "system-only" || target.course ? COURSE_CONTENT_TIERS : CHROME_TIERS;
    for (const hit of findJargon(target.text, tiers)) {
      hits.push(formatJargonHit(hit, target.where));
    }
  }
  expect(hits, `${label}: banned jargon detected`).toEqual([]);
}

/** Switches appearance to Dark inside the Account menu via pure keyboard controls. */
async function switchThemeToDarkViaKeyboard(page: Page): Promise<void> {
  const trigger = page.getByRole("banner").getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true });
  await trigger.focus();
  await page.keyboard.press("ArrowDown");

  const menu = page.getByRole("menu", { name: ACCOUNT_MENU_LABEL });
  await expect(menu).toBeVisible();

  const darkRadio = menu.getByRole("menuitemradio", { name: "Dark" });
  await darkRadio.focus();
  await page.keyboard.press("Enter");
  await expect(darkRadio).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();
}

test.describe("desktop keyboard navigation, focus rings, and skip-to-main (1440x900)", () => {
  test("/: skip-to-main, zero traps, visible focus, tablist ArrowRight/Left, and Space/Enter controls", async ({
    page,
  }) => {
    const res = await page.goto("/");
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("tablist", { name: "Preview chapters" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "desktop /");

    await expectSkipToMainLandmark(page, "/");
    await assertKeyboardTraversalWithoutTrap(page, "/", 10, 4);

    // Pure keyboard control of the Preview chapters tablist (ArrowRight / ArrowLeft / Home / End).
    const tablist = page.getByRole("tablist", { name: "Preview chapters" });
    const tabs = tablist.getByRole("tab");
    await expect(tabs).toHaveCount(4);

    await tabs.first().focus();
    await expect(tabs.first()).toBeFocused();
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    const tabFocus = await readActiveFocus(page);
    expect(tabFocus.hasVisibleFocus, "/: focused chapter tab must show focus indicator").toBe(true);

    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(1)).toBeFocused();
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("ArrowLeft");
    await expect(tabs.nth(0)).toBeFocused();
    await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("End");
    await expect(tabs.nth(3)).toBeFocused();
    await expect(tabs.nth(3)).toHaveAttribute("aria-selected", "true");

    // In Chapter 4 (Practice Check), activate a choice using Space and verify state change.
    const firstChoice = page
      .locator('[role="tabpanel"]:not([inert]) button[aria-pressed]')
      .first();
    await firstChoice.focus();
    await page.keyboard.press("Space");
    await expect(firstChoice).toHaveAttribute("aria-pressed", "true");

    // Return to Chapter 1 with Home, then test playback toggle with Space and Enter.
    await tabs.nth(3).focus();
    await page.keyboard.press("Home");
    await expect(tabs.first()).toBeFocused();

    const playbackBtn = page.locator('[data-playback-control="true"]');
    await playbackBtn.focus();
    const initialPressed = (await playbackBtn.getAttribute("aria-pressed")) === "true";
    await page.keyboard.press("Space");
    await expect(playbackBtn).toHaveAttribute("aria-pressed", String(!initialPressed));
    await page.keyboard.press("Enter");
    await expect(playbackBtn).toHaveAttribute("aria-pressed", String(initialPressed));
  });

  test("/progress: skip-to-main, zero traps, visible focus, details keyboard toggle, and Account menu Escape restore", async ({
    signedInPage: page,
  }) => {
    resetLearner();
    seedLearnerProgressFixtures();

    const res = await page.goto("/progress");
    expect(res?.status()).toBe(200);
    await expect(page.getByTestId("progress-concept-map-summary")).toBeVisible();
    await expect(page.getByTestId("progress-know")).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: PROGRESS_COPY.loading })).toHaveCount(0);
    await assertNoHorizontalOverflow(page, "desktop /progress");

    await expectSkipToMainLandmark(page, "/progress");
    await assertKeyboardTraversalWithoutTrap(page, "/progress", 10, 4);

    // Toggle a class <details> accordion in "What you know" with keyboard Space/Enter.
    const firstDetails = page.getByTestId("progress-know").locator("details").first();
    const firstSummary = firstDetails.locator("summary");
    await expect(firstSummary).toBeVisible();
    const wasOpen = await firstDetails.evaluate((el) => (el as HTMLDetailsElement).open);

    await firstSummary.focus();
    const summaryFocus = await readActiveFocus(page);
    expect(summaryFocus.hasVisibleFocus, "/progress: focused summary must show focus indicator").toBe(true);
    await page.keyboard.press("Space");
    await expect
      .poll(() => firstDetails.evaluate((el) => (el as HTMLDetailsElement).open))
      .toBe(!wasOpen);
    await page.keyboard.press("Enter");
    await expect
      .poll(() => firstDetails.evaluate((el) => (el as HTMLDetailsElement).open))
      .toBe(wasOpen);

    // Account menu keyboard navigation and Escape focus restoration.
    const accountTrigger = page
      .getByRole("banner")
      .getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true });
    await accountTrigger.focus();
    await page.keyboard.press("ArrowDown");
    const menu = page.getByRole("menu", { name: ACCOUNT_MENU_LABEL });
    await expect(menu).toBeVisible();
    const items = menu.locator('[role^="menuitem"]');
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(accountTrigger).toBeFocused();
  });

  test("/map: skip-to-main, zero traps, visible focus, and pure keyboard Track & Status filter controls", async ({
    signedInPage: page,
  }) => {
    resetLearner();

    const res = await page.goto("/map");
    expect(res?.status()).toBe(200);
    await expect(page.getByTestId("map-summary")).toBeVisible();
    const mapWidget = page.locator('[data-widget="ConceptMap"]');
    await expect(mapWidget).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: MAP_COPY.loading })).toHaveCount(0);
    await assertNoHorizontalOverflow(page, "desktop /map");

    await expectSkipToMainLandmark(page, "/map");
    await assertKeyboardTraversalWithoutTrap(page, "/map", 12, 4);

    // Pure keyboard activation of Track filter pills (Tab -> Enter / Space).
    const trackGroup = mapWidget.getByRole("group", { name: "Track filter" });
    const allTracksBtn = trackGroup.getByRole("button", { name: "All tracks", exact: true });
    const track1Btn = trackGroup.getByRole("button", { name: /^Track 1:/ });
    const track2Btn = trackGroup.getByRole("button", { name: /^Track 2:/ });

    await expect(allTracksBtn).toHaveAttribute("aria-pressed", "true");
    await allTracksBtn.focus();
    await expect(allTracksBtn).toBeFocused();
    const trackFocus = await readActiveFocus(page);
    expect(trackFocus.hasVisibleFocus, "/map: All tracks button must show focus indicator").toBe(true);

    // Tab to Track 1 and press Enter.
    await page.keyboard.press("Tab");
    await expect(track1Btn).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(track1Btn).toHaveAttribute("aria-pressed", "true");
    await expect(allTracksBtn).toHaveAttribute("aria-pressed", "false");
    await expect(mapWidget).not.toContainText("Showing 76 of 76");

    // Tab to Track 2 and press Space.
    await page.keyboard.press("Tab");
    await expect(track2Btn).toBeFocused();
    await page.keyboard.press("Space");
    await expect(track2Btn).toHaveAttribute("aria-pressed", "true");
    await expect(track1Btn).toHaveAttribute("aria-pressed", "false");

    // Cross-track weave toggle via keyboard Space then Enter.
    const crossTrackBtn = mapWidget.getByRole("button", { name: /cross-track weave only/i });
    await crossTrackBtn.focus();
    await page.keyboard.press("Space");
    await expect(crossTrackBtn).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Enter");
    await expect(crossTrackBtn).toHaveAttribute("aria-pressed", "false");

    // Mastery status filter via keyboard Space / Enter.
    const statusGroup = mapWidget.getByRole("group", { name: "Mastery status filter" });
    const lockedStatusBtn = statusGroup.getByRole("button", { name: "Locked", exact: true });
    const allStatusBtn = statusGroup.getByRole("button", { name: "All", exact: true });
    await lockedStatusBtn.focus();
    await page.keyboard.press("Space");
    await expect(lockedStatusBtn).toHaveAttribute("aria-pressed", "true");
    await allStatusBtn.focus();
    await page.keyboard.press("Enter");
    await expect(allStatusBtn).toHaveAttribute("aria-pressed", "true");

    // Reset track filter back to All tracks via Enter and confirm all 76 concepts return.
    await allTracksBtn.focus();
    await page.keyboard.press("Enter");
    await expect(allTracksBtn).toHaveAttribute("aria-pressed", "true");
    await expect(mapWidget).toContainText("Showing 76 of 76");

    // Select a different concept node using Enter and verify inspector updates.
    const targetNode = mapWidget
      .locator("button[aria-pressed]")
      .filter({ hasText: /Time Value of Money/i })
      .first();
    await expect(targetNode).toBeVisible();
    await targetNode.focus();
    await page.keyboard.press("Enter");
    await expect(targetNode).toHaveAttribute("aria-pressed", "true");
    const inspector = mapWidget.getByRole("complementary", { name: "Selected concept details" });
    await expect(inspector).toBeVisible();
    await expect(inspector).toContainText("Time Value of Money");

    // Account menu Escape focus restore.
    const accountTrigger = page
      .getByRole("banner")
      .getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true });
    await accountTrigger.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", { name: ACCOUNT_MENU_LABEL });
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(accountTrigger).toBeFocused();
  });

  test("/dev/widgets: skip-to-main, zero traps, visible focus, slider ArrowRight/Left, switch/sorter Space/Enter, and Escape", async ({
    signedInPage: page,
  }) => {
    resetLearner();

    const res = await page.goto("/dev/widgets");
    expect(res?.status()).toBe(200);
    await expect(page.locator("#visual-primitives")).toBeVisible();
    await expect(page.locator("[data-server-macro]").first()).toBeVisible();
    await assertNoHorizontalOverflow(page, "desktop /dev/widgets");

    await expectSkipToMainLandmark(page, "/dev/widgets");
    await assertKeyboardTraversalWithoutTrap(page, "/dev/widgets", 10, 4);

    // Range slider keyboard control (ArrowRight / ArrowLeft) + aria-valuetext update.
    const visitsSlider = page.getByRole("slider", { name: "Monthly Patient Visits" });
    await expect(visitsSlider).toBeVisible();
    await visitsSlider.focus();
    await expect(visitsSlider).toBeFocused();
    const sliderFocus = await readActiveFocus(page);
    expect(sliderFocus.hasVisibleFocus, "/dev/widgets: focused slider must show focus indicator").toBe(
      true,
    );
    const initialValue = Number(await visitsSlider.inputValue());
    const initialValueText = await visitsSlider.getAttribute("aria-valuetext");
    expect(initialValueText).toBeTruthy();

    await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () => Number(await visitsSlider.inputValue()))
      .toBeGreaterThan(initialValue);
    const raisedValueText = await visitsSlider.getAttribute("aria-valuetext");
    expect(raisedValueText).not.toBe(initialValueText);

    await page.keyboard.press("ArrowLeft");
    await expect
      .poll(async () => Number(await visitsSlider.inputValue()))
      .toBe(initialValue);

    // Switch toggle via Space then Enter.
    const leaseSwitch = page.getByRole("switch", { name: "Capitalize Equipment Lease" });
    await leaseSwitch.focus();
    await expect(leaseSwitch).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("Space");
    await expect(leaseSwitch).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Enter");
    await expect(leaseSwitch).toHaveAttribute("aria-checked", "false");

    // ChartSeries display mode buttons via Space and Enter.
    const chartModeGroup = page.getByRole("group", { name: "Chart display mode" });
    const waterfallBtn = chartModeGroup.getByRole("button", { name: "Waterfall", exact: true });
    const groupedBtn = chartModeGroup.getByRole("button", { name: "Grouped", exact: true });
    await waterfallBtn.focus();
    await page.keyboard.press("Space");
    await expect(waterfallBtn).toHaveAttribute("aria-pressed", "true");
    await groupedBtn.focus();
    await page.keyboard.press("Enter");
    await expect(groupedBtn).toHaveAttribute("aria-pressed", "true");

    // ConceptSorter keyboard assignment via Enter and removal via Space.
    const assignBtn = page.getByRole("button", {
      name: "Assign CapEx for bottling equipment to Investing",
    });
    await assignBtn.focus();
    await page.keyboard.press("Enter");
    await expect(assignBtn).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("1 of 3 sorted")).toBeVisible();
    await page.keyboard.press("Space");
    await expect(assignBtn).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByText("0 of 3 sorted")).toBeVisible();

    // Account menu Escape restores focus on /dev/widgets header.
    const accountTrigger = page
      .getByRole("banner")
      .getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true });
    await accountTrigger.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", { name: ACCOUNT_MENU_LABEL });
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(accountTrigger).toBeFocused();
  });
});

test.describe("reload state restoration on /map and /progress", () => {
  test("/map reload restores ?concept= URL param, persisted mastery, and dark theme with zero 5xx or console errors", async ({
    signedInPage: page,
  }) => {
    resetLearner();
    seedLearnerProgressFixtures();

    const serverErrors: string[] = [];
    const reloadConsoleErrors: string[] = [];
    const reloadPageErrors: string[] = [];
    page.on("response", (response) => {
      if (response.status() >= 500) {
        serverErrors.push(`${response.status()} ${response.request().method()} ${response.url()}`);
      }
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") reloadConsoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      reloadPageErrors.push(err.message);
    });

    const targetUrl = "/map?concept=concept.income_statement";
    const firstRes = await page.goto(targetUrl);
    expect(firstRes?.status()).toBe(200);

    const summary = page.getByTestId("map-summary");
    await expect(summary).toBeVisible();
    await expect(summary).toContainText("76");
    await expect(summary).toContainText("2");

    const inspector = page
      .locator('[data-widget="ConceptMap"]')
      .getByRole("complementary", { name: "Selected concept details" });
    await expect(inspector).toContainText("Income Statement");
    await expect(inspector).toContainText("Solid");

    // Persist dark theme in localStorage via keyboard before reload.
    await switchThemeToDarkViaKeyboard(page);

    const reloadRes = await page.reload({ waitUntil: "domcontentloaded" });
    expect(reloadRes?.status()).toBe(200);

    // Zero error flash, URL param preserved, dark theme and persisted mastery restored.
    await expect(page.locator("#main-content").getByRole("alert")).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe("/map");
    expect(new URL(page.url()).searchParams.get("concept")).toBe("concept.income_statement");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await expect(summary).toBeVisible();
    await expect(summary).toContainText("76");
    await expect(summary).toContainText("2");
    await expect(inspector).toContainText("Income Statement");
    await expect(inspector).toContainText("Solid");

    expect(serverErrors, "/map reload must produce zero HTTP 5xx responses").toEqual([]);
    expect(reloadConsoleErrors, "/map reload must produce zero console.error logs").toEqual([]);
    expect(reloadPageErrors, "/map reload must produce zero uncaught page errors").toEqual([]);
  });

  test("/progress reload restores persisted Anchor Company, chronological briefs, refresh queue, theme, and URL state with zero 5xx or console errors", async ({
    signedInPage: page,
  }) => {
    resetLearner();
    seedLearnerProgressFixtures();

    const serverErrors: string[] = [];
    const reloadConsoleErrors: string[] = [];
    const reloadPageErrors: string[] = [];
    page.on("response", (response) => {
      if (response.status() >= 500) {
        serverErrors.push(`${response.status()} ${response.request().method()} ${response.url()}`);
      }
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") reloadConsoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      reloadPageErrors.push(err.message);
    });

    const firstRes = await page.goto("/progress?from=map#progress-know");
    expect(firstRes?.status()).toBe(200);

    const mapSummary = page.getByTestId("progress-concept-map-summary");
    const briefsSection = page.getByTestId("progress-decision-briefs");
    const refreshSection = page.getByTestId("progress-refresh");
    const knowSection = page.getByTestId("progress-know");

    await expect(mapSummary).toContainText("76");
    await expect(briefsSection).toContainText("COST");
    await expect(briefsSection.getByTestId("decision-brief-card")).toHaveCount(2);
    await expect(refreshSection).toContainText("Income Statement");
    await expect(knowSection).toBeVisible();

    // Persist dark theme before reload.
    await switchThemeToDarkViaKeyboard(page);

    const reloadRes = await page.reload({ waitUntil: "domcontentloaded" });
    expect(reloadRes?.status()).toBe(200);

    await expect(page.locator("#main-content").getByRole("alert")).toHaveCount(0);
    const reloadedUrl = new URL(page.url());
    expect(reloadedUrl.pathname).toBe("/progress");
    expect(reloadedUrl.searchParams.get("from")).toBe("map");
    expect(reloadedUrl.hash).toBe("#progress-know");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await expect(mapSummary).toContainText("76");
    await expect(briefsSection).toContainText("COST");
    const cards = briefsSection.getByTestId("decision-brief-card");
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0)).toContainText("Lab 1.1: Follow the Cash");
    await expect(cards.nth(1)).toContainText("Lab 1.2: First-Pass Stock Screen");
    await expect(refreshSection).toContainText("Income Statement");
    await expect(knowSection).toContainText("Mastered");

    expect(serverErrors, "/progress reload must produce zero HTTP 5xx responses").toEqual([]);
    expect(reloadConsoleErrors, "/progress reload must produce zero console.error logs").toEqual([]);
    expect(reloadPageErrors, "/progress reload must produce zero uncaught page errors").toEqual([]);
  });
});

test.describe("zero banned jargon (bannedJargon.json) in visible DOM text and ARIA attributes", () => {
  test("bannedJargon.json rules pass cleanly across /, /progress, /map, and learner visual surfaces", async ({
    page,
    signedInPage,
  }) => {
    expect(bannedJargon.tiers.system.length).toBeGreaterThan(0);
    expect(bannedJargon.tiers.chrome.length).toBeGreaterThan(0);

    await test.step("signed-out / across all 4 hero chapters", async () => {
      const res = await page.goto("/");
      expect(res?.status()).toBe(200);
      const tabs = page.getByRole("tablist", { name: "Preview chapters" }).getByRole("tab");
      const tabCount = await tabs.count();
      for (let i = 0; i < tabCount; i += 1) {
        await tabs.nth(i).click();
        await expect(tabs.nth(i)).toHaveAttribute("aria-selected", "true");
        await expectZeroBannedJargonInVisibleDomAndAttrs(page, `signed-out / chapter ${i + 1}`);
      }
    });

    resetLearner();
    seedLearnerProgressFixtures();

    await test.step("signed-in /progress with populated briefs and Account menu open", async () => {
      const res = await signedInPage.goto("/progress");
      expect(res?.status()).toBe(200);
      await expect(signedInPage.getByTestId("progress-decision-briefs")).toContainText("COST");
      await expect(
        signedInPage.getByRole("status").filter({ hasText: PROGRESS_COPY.loading }),
      ).toHaveCount(0);
      await expectZeroBannedJargonInVisibleDomAndAttrs(signedInPage, "signed-in /progress");
      await openAccountMenu(signedInPage);
      await expectZeroBannedJargonInVisibleDomAndAttrs(
        signedInPage,
        "signed-in /progress + Account menu",
      );
      await closeAccountMenu(signedInPage);
    });

    await test.step("signed-in /map with Track 2 filtered and Account menu open", async () => {
      const res = await signedInPage.goto("/map");
      expect(res?.status()).toBe(200);
      const mapWidget = signedInPage.locator('[data-widget="ConceptMap"]');
      await expect(mapWidget).toBeVisible();
      await expect(
        signedInPage.getByRole("status").filter({ hasText: MAP_COPY.loading }),
      ).toHaveCount(0);
      await expectZeroBannedJargonInVisibleDomAndAttrs(signedInPage, "signed-in /map");

      await mapWidget
        .getByRole("group", { name: "Track filter" })
        .getByRole("button", { name: /^Track 2:/ })
        .click();
      await openAccountMenu(signedInPage);
      await expectZeroBannedJargonInVisibleDomAndAttrs(
        signedInPage,
        "signed-in /map Track 2 + Account menu",
      );
      await closeAccountMenu(signedInPage);
    });

    await test.step("/dev/widgets server-rendered learner @macro visual surfaces (system tier)", async () => {
      const res = await signedInPage.goto("/dev/widgets");
      expect(res?.status()).toBe(200);
      const macroSurface = signedInPage
        .locator('[data-server-macro] [data-visual-primitive="VisualStage"]')
        .first();
      await expect(macroSurface).toBeVisible();
      await expectZeroBannedJargonInVisibleDomAndAttrs(
        signedInPage,
        "/dev/widgets server @macro visual surface",
        {
          rootSelector: '[data-server-macro] [data-visual-primitive="VisualStage"]',
          tiersMode: "system-only",
        },
      );
    });
  });
});
