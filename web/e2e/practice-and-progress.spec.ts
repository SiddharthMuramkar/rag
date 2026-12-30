/**
 * What someone decided in the practice labs, in Notebook (/notebook?tab=review), and the labs between the lessons on
 * /learn. The rest of those two pages is in lessons-and-progress.spec.ts.
 */
import { DatabaseSync } from "node:sqlite";

import { OFFLINE_MOCK_USER } from "../src/lib/auth/config";
import { JOURNEY_COPY } from "../src/copy/glass/lessons";
import { NOTEBOOK } from "../src/copy/notebook";
import { LAB_TITLES, LESSONS } from "../src/copy/lessons";
import { expect, resetLearner, test, URLS } from "./fixtures";
import { expectNoJargon, expectQuietHeader } from "./helpers/chrome";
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

test.describe("the practice labs outside their own pages", () => {
  test("/notebook?tab=review shows what someone decided in practice, newest first, in plain words", async ({
    signedInPage,
  }) => {
    resetLearner();

    // Two saved decisions, inserted out of order.
    withE2eDb((db) => {
      db.prepare(
        `INSERT OR IGNORE INTO users (user_id, email, display_name, created_at, updated_at)
         VALUES (?, ?, ?, '2026-03-01T10:00:00Z', '2026-03-01T10:00:00Z')`,
      ).run(OFFLINE_MOCK_USER.id, OFFLINE_MOCK_USER.email, "Alex Learner");

      db.prepare(
        `INSERT OR REPLACE INTO anchor_companies (user_id, ticker, selected_at, updated_at)
         VALUES (?, 'COST', '2026-03-01T10:00:00Z', '2026-03-01T10:00:00Z')`,
      ).run(OFFLINE_MOCK_USER.id);

      // Lab 1.2 first, Lab 1.1 second: the backend sorts them by time.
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

    });

    await signedInPage.goto("/progress");
    await expect(signedInPage).toHaveURL(/\/notebook\?tab=review$/);
    const disclosure = signedInPage.getByTestId("disclosure-practice-calls");
    await expect(disclosure.locator("summary")).toContainText(NOTEBOOK.review.practiceCallsHeading);
    const briefs = signedInPage.getByTestId("progress-decision-briefs");
    const decided = briefs.getByTestId("decision-brief-card");
    await expect(decided).toHaveCount(2);
    await expect(decided.nth(0)).toContainText(/You looked at Costco.* and decided it's safe to lend to, and you'd keep an eye on it\./);
    await expect(decided.nth(0)).toContainText("Operating margin falling below 2.5% for two straight quarters.");
    await expect(decided.nth(1)).toContainText(/You looked at Costco.* and decided its profit is backed by real cash\./);
    await expect(decided.nth(1).getByRole("link")).toHaveAttribute("href", /^\/learn\/lab\/lab\.1_1/);
    // No evidence figures, dates or codes come with them.
    expect(await briefs.innerText()).not.toMatch(/28\.4x|\$11\.3B|202[56]|COST|NVDA/);

    await expectQuietHeader(signedInPage, { signedIn: true, label: "populated /notebook?tab=review" });
    await expectNoJargon(signedInPage, "populated /notebook?tab=review");
    const mainText = (await signedInPage.locator("#main-content").textContent()) ?? "";
    expect(mainText).not.toMatch(GAMIFICATION_RE);
    expect(mainText).not.toMatch(RAW_ID_RE);
  });

  test("/learn has the two open practice labs between the lessons they follow, closed until those are done", async ({
    signedInPage,
  }) => {
    resetLearner();

    // The course plans 17 labs. The two that are built are in the list, and nothing hints at the others.
    const res = await signedInPage.request.get(`${URLS.signedIn}/api/bff/api/curriculum`);
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { tracks: Array<{ labs: Array<{ lab_id: string; enabled: boolean }> }> };
    const allLabs = body.tracks.flatMap((t) => t.labs);
    expect(allLabs).toHaveLength(17);
    expect(allLabs.filter((lab) => lab.enabled).map((lab) => lab.lab_id)).toEqual(["lab.1_1", "lab.1_2"]);

    await signedInPage.goto("/learn");
    for (const lab of ["lab.1_1", "lab.1_2"]) {
      const row = signedInPage.getByTestId(`journey-lab-${lab}`);
      await expect(row).toHaveAttribute("data-locked", "true");
      await expect(row).toContainText(LAB_TITLES[lab]);
      await expect(row).toContainText(JOURNEY_COPY.optionalLabBadge);
      await expect(row).toContainText(LESSONS.notOpen);
      await expect(row).toContainText("Opens after you finish");
    }

    await expectQuietHeader(signedInPage, { signedIn: true, label: "/learn with labs" });
    await expectNoJargon(signedInPage, "/learn with labs");
    const mainText = (await signedInPage.locator("#main-content").textContent()) ?? "";
    expect(mainText).not.toMatch(RAW_ID_RE);
    expect(mainText).not.toMatch(GAMIFICATION_RE);
  });
});
