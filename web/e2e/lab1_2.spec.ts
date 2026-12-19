/**
 * Issue #105 — Lab 1.2 ("First-Pass Stock Screen"), Lab 1.1 -> Lab 1.2 brief digest carryover,
 * Anchor Company switch neutral baseline_snapshot, dual Lender/Owner verdicts, -20% revenue shock,
 * and Class 1 completion gate unlocking Class 2 (plus unlock_all bypass).
 */
import { DatabaseSync } from "node:sqlite";

import { OFFLINE_MOCK_USER } from "../src/lib/auth/config";
import { expect, lessonPath, resetLearner, test, URLS } from "./fixtures";
import { expectNoJargon } from "./helpers/chrome";
import { requireEnv } from "./support/env";

const GAMIFICATION_RE = /\b(streak|streaks|badge|badges|points|leaderboard|leaderboards|countdown|xp)\b/i;
const RAW_ID_RE = /\b(track|module|session|lesson|obj|beat|concept|item|asmt|lab|brief)\.[a-z0-9][a-z0-9_]+\b/;

function seedClass1SessionsCompleted(): void {
  const dbPath = requireEnv("PLAYWRIGHT_DATABASE_PATH");
  const db = new DatabaseSync(dbPath, { timeout: 5_000, enableForeignKeyConstraints: true });
  try {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        `INSERT OR IGNORE INTO users (user_id, email, display_name, created_at, updated_at)
         VALUES (?, ?, ?, '2026-03-01T10:00:00Z', '2026-03-01T10:00:00Z')`,
      ).run(OFFLINE_MOCK_USER.id, OFFLINE_MOCK_USER.email, "Alex Learner");

      const class1Sessions = db
        .prepare(
          `SELECT session_id, has_test FROM sessions WHERE track_id = 'track.1_accounting' ORDER BY session_id`,
        )
        .all() as Array<{ session_id: string; has_test: number }>;

      const insertCompletion = db.prepare(
        `INSERT OR REPLACE INTO session_completions (user_id, session_id, completion_kind, completed_at)
         VALUES (?, ?, ?, '2026-03-10T10:00:00Z')`,
      );
      for (const row of class1Sessions) {
        insertCompletion.run(
          OFFLINE_MOCK_USER.id,
          row.session_id,
          row.has_test ? "test_passed" : "lesson_completed",
        );
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  } finally {
    db.close();
  }
}

test.describe("Lab 1.2 First-Pass Stock Screen, Anchor switch carryover, and Class 2 unlock gate", () => {
  test("Lab 1.1 -> Lab 1.2 carryover -> Anchor switch -> Phase 1/2 defense -> Class 2 unlock & /progress", async ({
    signedInPage,
  }) => {
    resetLearner();
    seedClass1SessionsCompleted();

    // 1. With all Class 1 sessions done and Lab 1.2 incomplete, Lab 1.2 is open on /learn while Class 2 is gated (403).
    const gatedStart = await signedInPage.request.post(
      `${URLS.signedIn}/api/bff/api/lesson/session.2_00_preview/start`,
      { data: {} },
    );
    expect(gatedStart.status()).toBe(403);

    await signedInPage.goto("/learn");
    const lab12Row = signedInPage.getByTestId("journey-lab-lab.1_2");
    await expect(lab12Row).toBeVisible();
    await expect(lab12Row).toContainText("Open lab");

    // 2. Complete Lab 1.1 on Chipotle (CMG) so Lab 1.2 starts with a live same-Anchor Lab 1.1 brief digest.
    await signedInPage.goto("/learn/lab/lab.1_1");
    await expect(signedInPage.getByRole("heading", { name: "Choose your Anchor Company" })).toBeVisible();
    await signedInPage.getByRole("button", { name: /Chipotle Mexican Grill/i }).click();

    await expect(signedInPage.getByTestId("lab-workspace-pane")).toBeVisible();
    await signedInPage.getByRole("button", { name: "Tag Net Income (Consolidated)" }).click();
    await signedInPage.getByRole("button", { name: "Tag Operating Cash Flow (OCF)" }).click();
    await signedInPage.getByRole("button", { name: "Tag Capital Expenditures (CapEx)" }).click();
    await signedInPage
      .getByRole("button", { name: "Tag Ending Cash & Restricted Cash (Cash Flow Statement)" })
      .click();

    await signedInPage.locator("#lab-fcf-input").fill("1447.59");
    await signedInPage.locator("#lab-cash-input").fill("385.91");
    await signedInPage.getByRole("button", { name: "Yes, payouts exceed FCF" }).click();
    await signedInPage
      .getByRole("button", { name: /Payment timing \(working capital\) and non-cash charges/i })
      .click();

    await signedInPage.getByRole("button", { name: "Mixed — Watch Closely" }).click();
    await signedInPage.getByRole("button", { name: /OCF \/ Net Income/i }).click();
    await signedInPage.getByRole("button", { name: /Headline Free Cash Flow/i }).click();
    await signedInPage
      .locator("#lab-falsifier-input")
      .fill("If operating cash flow falls below net income for two straight years, my view changes.");
    await signedInPage.getByRole("button", { name: "Commit Decision Brief" }).click();

    await expect(signedInPage.getByRole("heading", { name: "Defend Your Call" })).toBeVisible();
    const composer = signedInPage.locator("#lab-composer-input");
    await composer.fill(
      "Operating cash flow of $2,113.93M beats Net Income, Headline FCF is $1,447.59M, buybacks exceeded FCF, and cash plus restricted cash totals $385.91M.",
    );
    await signedInPage.getByRole("button", { name: "Send" }).click();
    await expect(signedInPage.getByTestId("lab-tutor-pane")).toContainText("Tutor");
    await expect(composer).toBeEnabled();

    await composer.fill(
      "Because share repurchases are discretionary rather than an operating shortfall, I keep Mixed — Watch Closely and watch cash stability.",
    );
    await signedInPage.getByRole("button", { name: "Send" }).click();
    await expect(signedInPage.getByRole("heading", { name: "Decision Brief Saved" })).toBeVisible();

    // 3. Open Lab 1.2 on same Anchor (CMG) -> Lab 1.1 brief digest carries over cleanly.
    await signedInPage.goto("/learn/lab/lab.1_2");
    await expect(signedInPage.getByTestId("lab-workspace-pane")).toBeVisible();
    const carryoverBanner = signedInPage.getByTestId("lab-carryover-banner");
    await expect(carryoverBanner).toHaveAttribute("data-carryover-source", "prior_brief");
    await expect(carryoverBanner).toContainText("Carried Over from Lab 1.1");
    await expect(carryoverBanner).toContainText("Mixed — Watch Closely");
    await expectNoJargon(signedInPage, "Lab 1.2 carryover");

    // 4. Switch Anchor Company CMG -> Delta Air Lines (DAL) -> neutral baseline_snapshot without fabricated opinion.
    await signedInPage.getByRole("button", { name: "Company: CMG" }).click();
    await expect(signedInPage.getByRole("heading", { name: "Choose your Anchor Company" })).toBeVisible();
    await expect(signedInPage.getByText(/Skip Lab/i)).toHaveCount(0);
    await signedInPage.getByRole("button", { name: /Show all 8 companies/i }).click();
    await signedInPage.getByRole("button", { name: /Delta Air Lines/i }).click();

    await expect(signedInPage.getByTestId("lab-workspace-pane")).toBeVisible();
    await expect(signedInPage.getByTestId("lab-carryover-banner")).toHaveAttribute(
      "data-carryover-source",
      "baseline_snapshot",
    );
    await expect(signedInPage.getByTestId("lab-carryover-banner")).toContainText("Anchor Company Switched");
    await expect(signedInPage.getByTestId("lab-carryover-banner")).toContainText("CMG → DAL");
    await expect(signedInPage.getByTestId("lab-carryover-banner")).toContainText("Neutral Filing Baseline");

    // Live 60 fps -20% revenue shock preview confirms Delta breaks 1.0x all-in interest coverage (-1.52x).
    await expect(signedInPage.getByTestId("lab12-live-stressed-cov")).toHaveText("-1.52x");
    const shockSlider = signedInPage.locator("#lab12-shock-slider");
    await shockSlider.fill("-30");
    await expect(signedInPage.getByTestId("lab12-live-stressed-cov")).not.toHaveText("-1.52x");
    await signedInPage.getByRole("button", { name: "Reset -20%" }).click();
    await expect(signedInPage.getByTestId("lab12-live-stressed-cov")).toHaveText("-1.52x");

    // 5. Complete Lab 1.2 Phase 1 (Step 1 tags, Step 2 checks, Step 3 dual verdicts + pills, Step 4 falsifier).
    await signedInPage.getByRole("button", { name: "Tag Operating Income (EBIT)" }).click();
    await signedInPage.getByRole("button", { name: "Tag Gross Interest Expense" }).click();
    await signedInPage.getByRole("button", { name: "Tag ASC 842 Operating Lease Liabilities" }).click();
    await signedInPage.getByRole("button", { name: "Tag Cash & Short-Term Investments" }).click();

    await signedInPage.locator("#lab12-roic-input").fill("12.80");
    await signedInPage.locator("#lab12-cov-input").fill("5.48");
    await signedInPage.locator("#lab12-stress-cov-input").fill("-1.52");
    await signedInPage.getByRole("button", { name: "Yes, coverage drops below 1.0x" }).click();
    await signedInPage
      .getByRole("button", { name: /Lenders focus on downside debt-service cushion under stress/i })
      .click();

    await signedInPage.getByRole("button", { name: "Fragile Credit" }).click();
    await signedInPage.getByRole("button", { name: "Pass" }).click();
    await signedInPage.getByRole("button", { name: /Basis B After-Tax ROIC:/i }).click();
    await signedInPage.getByRole("button", { name: /Stressed All-In Coverage/i }).click();
    await signedInPage
      .locator("#lab-falsifier-input")
      .fill(
        "If Delta cuts fixed costs so all-in coverage stays above 2x under a -20% shock, I would revisit my call.",
      );
    await signedInPage.getByRole("button", { name: "Commit Decision Brief" }).click();

    // 6. Phase 2 Defense: trigger [ERR] blocker -> Revise Brief -> clean defense -> saved dual-verdict Brief!
    await expect(signedInPage.getByRole("heading", { name: "Defend Your Call" })).toBeVisible();
    await composer.fill(
      "After a -20% shock coverage stays positive above 1x and Delta's 0.40x current ratio is benign supplier float.",
    );
    await signedInPage.getByRole("button", { name: "Send" }).click();
    await expect(signedInPage.getByTestId("lab-tutor-pane").getByRole("alert").first()).toBeVisible();
    await signedInPage.getByRole("button", { name: "Revise Brief" }).first().click();

    await expect(signedInPage.getByRole("button", { name: "Commit Decision Brief" })).toBeVisible();
    await signedInPage.getByRole("button", { name: "Commit Decision Brief" }).click();
    await expect(signedInPage.getByRole("heading", { name: "Defend Your Call" })).toBeVisible();

    await composer.fill(
      "Under a -20% revenue shock, high fixed operating costs push Delta's EBIT negative and drop all-in coverage from 5.48x to -1.52x, while its 0.40x current ratio reflects air traffic liabilities rather than benign supplier float.",
    );
    await signedInPage.getByRole("button", { name: "Send" }).click();
    await expect(composer).toBeEnabled();

    await composer.fill(
      "Even if peak travel quarters stay profitable, fixed lease and fleet obligations keep my lender call at Fragile Credit and owner call at Pass unless fixed costs fall.",
    );
    await signedInPage.getByRole("button", { name: "Send" }).click();

    await expect(signedInPage.getByRole("heading", { name: "Decision Brief Saved" })).toBeVisible();
    await expect(signedInPage.getByTestId("lab-tutor-pane")).toContainText("DAL · Fragile Credit · Pass");

    const class2Link = signedInPage.getByRole("link", { name: /Continue to Class 2/i });
    await expect(class2Link).toHaveAttribute("href", lessonPath("session.2_00_preview"));
    await expectNoJargon(signedInPage, "Lab 1.2 completed");

    // 7. Clicking Continue to Class 2 opens session.2_00_preview cleanly (Class 2 gate is now unlocked!).
    await class2Link.click();
    await expect(signedInPage).toHaveURL(/\/learn\/session\.2_00_preview$/);
    await expect(signedInPage.getByTestId("tutor-message").first()).toBeVisible();

    // 8. /progress displays both chronological Decision Briefs (CMG Lab 1.1 + DAL Lab 1.2 dual verdict).
    await signedInPage.goto("/progress");
    const briefsSection = signedInPage.getByTestId("progress-decision-briefs");
    await expect(briefsSection).toContainText("DAL");
    await expect(briefsSection).toContainText("Lab 1.1: Follow the Cash");
    await expect(briefsSection).toContainText("Mixed — Watch Closely");
    await expect(briefsSection).toContainText("Lab 1.2: First-Pass Stock Screen");
    await expect(briefsSection).toContainText("Fragile Credit");
    await expect(briefsSection).toContainText("Pass");

    const progressText = (await signedInPage.locator("#main-content").textContent()) ?? "";
    expect(progressText).not.toMatch(GAMIFICATION_RE);
    expect(progressText).not.toMatch(RAW_ID_RE);
    await expectNoJargon(signedInPage, "/progress after Lab 1.2");
  });

  test("unlock_all preference bypasses the Class 1 Lab 1.2 gate and opens Class 2 immediately", async ({
    signedInPage,
  }) => {
    resetLearner();
    seedClass1SessionsCompleted();

    const lockedRes = await signedInPage.request.post(
      `${URLS.signedIn}/api/bff/api/lesson/session.2_00_preview/start`,
      { data: {} },
    );
    expect(lockedRes.status()).toBe(403);

    const prefRes = await signedInPage.request.put(`${URLS.signedIn}/api/bff/api/curriculum/preferences`, {
      data: { unlock_all: true },
    });
    expect(prefRes.status()).toBe(200);

    const res = await signedInPage.goto(lessonPath("session.2_00_preview"));
    expect(res?.status()).toBe(200);
    await expect(signedInPage.getByTestId("tutor-message").first()).toBeVisible();
  });
});
