/**
 * Issue #102 — Cross-Class Concept Map (/map), live 7_00 Concept Map, upgraded /progress
 * (Concept Map summary, chronological Anchor Company Decision Brief timeline, calm Refresh Queue),
 * and 17 Real-World Lab milestones on /learn.
 */
import { DatabaseSync } from "node:sqlite";

import { OFFLINE_MOCK_COOKIE_NAME, OFFLINE_MOCK_SIGNED_OUT_VALUE, OFFLINE_MOCK_USER } from "../src/lib/auth/config";
import { expect, lessonPath, resetLearner, test, URLS } from "./fixtures";
import { expectNoJargon, expectQuietHeader } from "./helpers/chrome";
import { passStepAndContinue } from "./helpers/lesson";
import { requireEnv } from "./support/env";

const GAMIFICATION_RE = /\b(streak|streaks|badge|badges|points|leaderboard|leaderboards|countdown|xp)\b/i;
const RAW_ID_RE = /\b(track|module|session|lesson|obj|beat|concept|item|asmt|lab|brief)\.[a-z0-9][a-z0-9_]+\b/;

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

test.describe("live /map, 7_00 Concept Map, upgraded /progress, and 17 Lab milestones", () => {
  test("/map is un-retired and protected by auth (redirects to /login, never 308 to /progress)", async ({
    signedInPage,
  }) => {
    resetLearner();

    // Signed-out request to /map redirects to /login?returnTo=%2Fmap (307), NOT 308 -> /progress.
    for (const target of ["/map", "/map/track-2"]) {
      const res = await signedInPage.request.get(`${URLS.signedIn}${target}`, {
        maxRedirects: 0,
        headers: {
          cookie: `${OFFLINE_MOCK_COOKIE_NAME}=${OFFLINE_MOCK_SIGNED_OUT_VALUE}`,
        },
      });
      expect(res.status(), `${target} signed-out redirect status`).toBe(307);
      const location = res.headers()["location"] ?? "";
      expect(location, `${target} redirects to /login with returnTo`).toContain(
        `/login?returnTo=${encodeURIComponent(target)}`,
      );
      expect(location, `${target} must not redirect to /progress`).not.toContain("/progress");
    }

    // Signed-in learner opens /map directly with HTTP 200 and renders the live Concept Map.
    const ok = await signedInPage.goto("/map");
    expect(ok?.status()).toBe(200);
    expect(new URL(signedInPage.url()).pathname).toBe("/map");
    await expect(signedInPage.getByRole("heading", { level: 1, name: "Concept Map" })).toBeVisible();
    await expect(signedInPage.locator('[data-widget="ConceptMap"]')).toBeVisible();
  });

  test("live /map renders the 7-Class 76-concept DAG and supports interactive filtering", async ({
    signedInPage,
  }) => {
    resetLearner();
    await signedInPage.goto("/map");

    const summary = signedInPage.getByTestId("map-summary");
    await expect(summary).toBeVisible();
    await expect(summary).toContainText("76");

    const mapWidget = signedInPage.locator('[data-widget="ConceptMap"]');
    await expect(mapWidget).toBeVisible();
    await expect(mapWidget).toContainText("76 concepts · 67 cross-track links");
    await expect(mapWidget).toContainText("Showing 76 of 76");

    // All 7 tracks appear as interactive filters.
    const trackGroup = mapWidget.getByRole("group", { name: "Track filter" });
    for (let n = 1; n <= 7; n += 1) {
      await expect(trackGroup.getByRole("button", { name: new RegExp(`^Track ${n}:`) })).toBeVisible();
    }

    // Cross-track weave filter narrows the DAG and resets cleanly.
    const crossTrackBtn = mapWidget.getByRole("button", { name: /Cross-track weave only/i });
    await crossTrackBtn.click();
    await expect(crossTrackBtn).toHaveAttribute("aria-pressed", "true");
    await expect(mapWidget).not.toContainText("Showing 76 of 76");
    await crossTrackBtn.click();
    await expect(mapWidget).toContainText("Showing 76 of 76");

    // Filter to Track 2 and inspect a concept node.
    await trackGroup.getByRole("button", { name: /^Track 2:/ }).click();
    const inspector = mapWidget.getByRole("complementary", { name: "Selected concept details" });
    await expect(inspector).toBeVisible();
    await expect(inspector.getByRole("link", { name: /Open the lesson/i })).toBeVisible();

    await expectQuietHeader(signedInPage, { signedIn: true, label: "live /map" });
    await expectNoJargon(signedInPage, "live /map");
    const mainText = (await signedInPage.locator("#main-content").textContent()) ?? "";
    expect(mainText).not.toMatch(GAMIFICATION_RE);
    expect(mainText).not.toMatch(RAW_ID_RE);
  });

  test("7_00 Concept Map mounts live learner mastery instead of static fixture props", async ({
    signedInPage,
  }) => {
    resetLearner();

    // Unlock all lessons (which also ensures the signed-in user row exists in SQLite).
    const unlock = await signedInPage.request.put(`${URLS.signedIn}/api/bff/api/curriculum/preferences`, {
      data: { unlock_all: true },
    });
    expect(unlock.status()).toBe(200);

    // Seed one Solid concept for this learner so live mastery diverges from any static fixture.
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

    const res = await signedInPage.goto(lessonPath("session.7_00_class_overview"));
    expect(res?.status()).toBe(200);
    await expect(signedInPage.getByTestId("tutor-message").first()).toBeVisible();

    // Advance from Beat 1 to Beat 2 where ConceptMap is mounted.
    await passStepAndContinue(signedInPage, "session.7_00_class_overview", 0);

    const mapWidget = signedInPage.locator('[data-widget="ConceptMap"]');
    await expect(mapWidget).toBeVisible();
    await expect(mapWidget).toContainText("76 concepts · 67 cross-track links");
    await expect(mapWidget).toContainText("Showing 76 of 76");

    // Filter to Solid concepts — must contain our live seeded concept only.
    const statusGroup = mapWidget.getByRole("group", { name: "Mastery status filter" });
    await statusGroup.getByRole("button", { name: "Solid", exact: true }).click();
    await expect(mapWidget).toContainText("Showing 1 of 76");
    await expect(mapWidget).toContainText("The Accounting Identity");

    await expectNoJargon(signedInPage, "7_00 live ConceptMap");
  });

  test("upgraded /progress shows Concept Map summary, empty + chronological Decision Briefs, and calm Refresh Queue", async ({
    signedInPage,
  }) => {
    resetLearner();

    // 1. Fresh learner: Concept Map summary links to /map, Decision Brief timeline shows calm empty state.
    await signedInPage.goto("/progress");
    const mapSummary = signedInPage.getByTestId("progress-concept-map-summary");
    await expect(mapSummary).toBeVisible();
    await expect(mapSummary).toContainText("76");

    const emptyBriefs = signedInPage.getByTestId("progress-decision-briefs");
    await expect(emptyBriefs).toBeVisible();
    await expect(emptyBriefs).toContainText("Complete Lab 1.1 to choose your Anchor Company");

    // Click direct link from /progress summary straight into /map.
    await mapSummary.getByRole("link", { name: /Open Concept Map/i }).click();
    await expect(signedInPage).toHaveURL(/\/map$/);
    await expect(signedInPage.locator('[data-widget="ConceptMap"]')).toBeVisible();

    // 2. Seed Anchor Company, 2 Decision Briefs (inserted out of chronological order), and 1 resurfaced concept.
    withE2eDb((db) => {
      db.prepare(
        `INSERT OR IGNORE INTO users (user_id, email, display_name, created_at, updated_at)
         VALUES (?, ?, ?, '2026-03-01T10:00:00Z', '2026-03-01T10:00:00Z')`,
      ).run(OFFLINE_MOCK_USER.id, OFFLINE_MOCK_USER.email, "Alex Learner");

      db.prepare(
        `INSERT OR REPLACE INTO anchor_companies (user_id, ticker, selected_at, updated_at)
         VALUES (?, 'COST', '2026-03-01T10:00:00Z', '2026-03-01T10:00:00Z')`,
      ).run(OFFLINE_MOCK_USER.id);

      // Insert Lab 1.2 first, Lab 1.1 second — backend must return them chronologically!
      db.prepare(
        `INSERT INTO decision_briefs (
          brief_id, user_id, lab_id, class_number, ticker, peer_ticker,
          verdict_json, evidence_pills_json, falsifier, trap_outcomes_json,
          revision_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 0, ?, ?)`,
      ).run(
        "brief.e2e_cost_1_2",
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

      db.prepare(
        `INSERT INTO decision_briefs (
          brief_id, user_id, lab_id, class_number, ticker, peer_ticker,
          verdict_json, evidence_pills_json, falsifier, trap_outcomes_json,
          revision_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 0, ?, ?)`,
      ).run(
        "brief.e2e_cost_1_1",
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

      // Simulate an immediately resurfaced missed interleaved_review concept (review_stage=0, due now).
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

    await signedInPage.goto("/progress");
    const briefsSection = signedInPage.getByTestId("progress-decision-briefs");
    await expect(briefsSection).toContainText("Anchor Company");
    await expect(briefsSection).toContainText("COST");

    const cards = briefsSection.getByTestId("decision-brief-card");
    await expect(cards).toHaveCount(2);
    // Chronological order: Lab 1.1 first, Lab 1.2 second.
    await expect(cards.nth(0)).toContainText("Lab 1.1: Follow the Cash");
    await expect(cards.nth(0)).toContainText("Cash-Backed");
    await expect(cards.nth(0)).toContainText("$11.3B");
    await expect(cards.nth(1)).toContainText("Lab 1.2: First-Pass Stock Screen");
    await expect(cards.nth(1)).toContainText("Safe Cushion");
    await expect(cards.nth(1)).toContainText("Watchlist");
    await expect(cards.nth(1)).toContainText("28.4x");

    // Zero timestamps, dates, or raw IDs inside Decision Briefs.
    const briefsText = (await briefsSection.textContent()) ?? "";
    expect(briefsText).not.toMatch(/2026|2025/);
    expect(briefsText).not.toMatch(RAW_ID_RE);
    await expect(briefsSection.locator("time")).toHaveCount(0);

    // Calm Refresh Queue shows the resurfaced concept with zero dates/countdowns/gamification.
    const refreshSection = signedInPage.getByTestId("progress-refresh");
    await expect(refreshSection).toBeVisible();
    await expect(refreshSection).toContainText("Income Statement");
    await expect(refreshSection.getByRole("link", { name: "Revisit the lesson" })).toBeVisible();
    const refreshText = (await refreshSection.textContent()) ?? "";
    expect(refreshText).not.toMatch(/\b\d+\s*(days?|hours?|minutes?|weeks?)\b/i);
    expect(refreshText).not.toMatch(/2026|2025|overdue|urgent/i);
    expect(refreshText).not.toMatch(GAMIFICATION_RE);

    await expectQuietHeader(signedInPage, { signedIn: true, label: "populated /progress" });
    await expectNoJargon(signedInPage, "populated /progress");
    const mainText = (await signedInPage.locator("#main-content").textContent()) ?? "";
    expect(mainText).not.toMatch(GAMIFICATION_RE);
    expect(mainText).not.toMatch(RAW_ID_RE);
  });

  test("/learn surfaces all 17 Real-World Lab milestones with Class 1 Labs enabled and Classes 2-7 coming soon", async ({
    signedInPage,
  }) => {
    resetLearner();

    // Curriculum API models all 17 Real-World Lab milestones across all 7 Classes:
    // Class 1 Labs (Lab 1.1 & Lab 1.2) are enabled; Classes 2-7 remain coming soon.
    const res = await signedInPage.request.get(`${URLS.signedIn}/api/bff/api/curriculum`);
    expect(res.status()).toBe(200);
    const body = (await res.json()) as {
      tracks: Array<{
        track: { number: number };
        labs: Array<{ lab_id: string; is_class_gate: boolean; enabled: boolean }>;
      }>;
    };
    const allLabs = body.tracks.flatMap((t) => t.labs);
    expect(allLabs).toHaveLength(17);
    expect(allLabs.filter((lab) => lab.enabled).map((lab) => lab.lab_id)).toEqual(["lab.1_1", "lab.1_2"]);
    expect(allLabs.filter((lab) => !lab.enabled)).toHaveLength(15);
    expect(allLabs.filter((lab) => lab.is_class_gate)).toHaveLength(7);

    // /learn renders Course 1's Lab 1.1 (Recommended) and Lab 1.2 (Course milestone) as Locked until their prerequisite lessons complete.
    await signedInPage.goto("/learn");
    await expect(signedInPage.getByTestId("journey-summary")).toBeVisible();

    const lab11 = signedInPage.getByTestId("journey-lab-lab.1_1");
    const lab12 = signedInPage.getByTestId("journey-lab-lab.1_2");
    await expect(lab11).toBeVisible();
    await expect(lab11).toContainText("Lab 1.1:");
    await expect(lab11).toContainText("Recommended");
    await expect(lab11).toContainText("Locked");

    await expect(lab12).toBeVisible();
    await expect(lab12).toContainText("Lab 1.2:");
    await expect(lab12).toContainText("Course milestone");
    await expect(lab12).toContainText("Locked");

    await expectQuietHeader(signedInPage, { signedIn: true, label: "/learn with labs" });
    await expectNoJargon(signedInPage, "/learn with labs");
    const mainText = (await signedInPage.locator("#main-content").textContent()) ?? "";
    expect(mainText).not.toMatch(RAW_ID_RE);
    expect(mainText).not.toMatch(GAMIFICATION_RE);
  });
});
