/**
 * Issue #104 — Real-World Lab 1.1 (Follow the Cash) end-to-end browser verification:
 * - Auth protection & Lesson 1.04a lock gate on /learn/lab/lab.1_1
 * - Anchor Company onboarding picker (4 featured starters + quiet all-8 toggle + contrast peer)
 * - Phase 1 4-step deterministic workspace + native #96 VisualRenderer (ComparisonTable, ChartSeries, DecisionPrompt)
 * - Commit -> Phase 2 SSE defense -> [ERR] trap blocker with Class 1 lesson link + Revise Brief
 * - Clean re-defense -> <= 1 [OP] stress question -> saved Decision Brief -> /progress Decision Brief timeline
 * - Optional Lab 1.1 skip recording neutral baseline_snapshot without fabricating opinions
 * - Zero banned jargon, quiet header, zero gamification, zero raw IDs, zero console errors
 */
import { OFFLINE_MOCK_COOKIE_NAME, OFFLINE_MOCK_SIGNED_OUT_VALUE } from "../src/lib/auth/config";
import { expect, resetLearner, test, URLS, type Page } from "./fixtures";
import { expectNoJargon, expectQuietHeader } from "./helpers/chrome";

const GAMIFICATION_RE = /\b(streak|streaks|badge|badges|points|leaderboard|leaderboards|countdown|xp)\b/i;
const RAW_ID_RE = /\b(track|module|session|lesson|obj|beat|concept|item|asmt|lab|brief|trap)\.[a-z0-9][a-z0-9_]+\b/;
const LAB_1_1_URL = "/learn/lab/lab.1_1";

async function unlockCurriculum(page: Page) {
  const res = await page.request.put(`${URLS.signedIn}/api/bff/api/curriculum/preferences`, {
    data: { unlock_all: true },
  });
  expect(res.status()).toBe(200);
}

test.describe("Real-World Lab 1.1 (Follow the Cash)", () => {
  test("protects /learn/lab/lab.1_1 behind auth and shows a calm lock screen before Lesson 1.04a", async ({
    signedInPage,
  }) => {
    resetLearner();

    // Signed-out visitor is redirected to /login?returnTo=... (307).
    const signedOutRes = await signedInPage.request.get(`${URLS.signedIn}${LAB_1_1_URL}`, {
      maxRedirects: 0,
      headers: {
        cookie: `${OFFLINE_MOCK_COOKIE_NAME}=${OFFLINE_MOCK_SIGNED_OUT_VALUE}`,
      },
    });
    expect(signedOutRes.status()).toBe(307);
    expect(signedOutRes.headers()["location"] ?? "").toContain(
      `/login?returnTo=${encodeURIComponent(LAB_1_1_URL)}`,
    );

    // Signed-in learner who has not finished Lesson 1.04a sees the calm locked state.
    const res = await signedInPage.goto(LAB_1_1_URL);
    expect(res?.status()).toBe(200);
    await expect(signedInPage.getByRole("heading", { level: 1, name: /Follow the Cash/i })).toBeVisible();
    await expect(signedInPage.getByText(/Finish Lesson 1\.04a/i)).toBeVisible();
    await expect(signedInPage.getByRole("link", { name: /Open Lesson 1\.04a/i })).toHaveAttribute(
      "href",
      "/learn/session.1_04a_cashflow_statements_illustrations",
    );

    await expectQuietHeader(signedInPage, { signedIn: true, label: "locked Lab 1.1" });
    await expectNoJargon(signedInPage, "locked Lab 1.1");
    const mainText = (await signedInPage.locator("#main-content").textContent()) ?? "";
    expect(mainText).not.toMatch(GAMIFICATION_RE);
    expect(mainText).not.toMatch(RAW_ID_RE);
  });

  test("runs full Lab 1.1 end-to-end: Anchor Picker -> VisualRenderer -> Commit -> [ERR] + Revise Brief -> saved Brief on /progress", async ({
    signedInPage,
  }) => {
    resetLearner();
    await unlockCurriculum(signedInPage);

    // 1. Anchor Company onboarding picker: 4 featured starters first, quiet all-8 toggle reveals full Core-8.
    const res = await signedInPage.goto(LAB_1_1_URL);
    expect(res?.status()).toBe(200);
    await expect(
      signedInPage.getByRole("heading", { level: 1, name: "Choose your Anchor Company" }),
    ).toBeVisible();

    await expect(signedInPage.getByRole("button", { name: /Costco Wholesale/i })).toBeVisible();
    await expect(signedInPage.getByRole("button", { name: /Chipotle Mexican Grill/i })).toBeVisible();
    await expect(signedInPage.getByRole("button", { name: /Procter & Gamble/i })).toBeVisible();
    await expect(signedInPage.getByRole("button", { name: /Microsoft/i })).toBeVisible();
    await expect(signedInPage.getByRole("button", { name: /NVIDIA/i })).toHaveCount(0);

    await expectQuietHeader(signedInPage, { signedIn: true, label: "Lab 1.1 anchor picker" });
    await expectNoJargon(signedInPage, "Lab 1.1 anchor picker");

    await signedInPage.getByRole("button", { name: /Show all 8 companies/i }).click();
    await expect(signedInPage.getByRole("button", { name: /NVIDIA/i })).toBeVisible();
    await expect(signedInPage.getByRole("button", { name: /Eli Lilly/i })).toBeVisible();
    await expect(signedInPage.getByRole("button", { name: /Exxon Mobil/i })).toBeVisible();
    await expect(signedInPage.getByRole("button", { name: /Delta Air Lines/i })).toBeVisible();

    // Select Chipotle (CMG) -> paired automatically with contrast peer Eli Lilly (LLY).
    await signedInPage.getByRole("button", { name: /Chipotle Mexican Grill/i }).click();

    const workspacePane = signedInPage.getByTestId("lab-workspace-pane");
    const tutorPane = signedInPage.getByTestId("lab-tutor-pane");
    await expect(workspacePane).toBeVisible();
    await expect(tutorPane).toBeVisible();
    await expect(
      workspacePane.getByRole("heading", { level: 1, name: /Chipotle Mexican Grill \(CMG\) vs\. Eli Lilly \(LLY\)/i }),
    ).toBeVisible();

    // Native #96 VisualRenderer mounted cleanly with zero VisualErrorCard and audited FY2025 CMG figures.
    const visualSurface = workspacePane.locator('[data-visual-surface-id="surf.lab_1_1_cmg_lly"]');
    await expect(visualSurface).toBeVisible();
    await expect(workspacePane.getByRole("alert")).toHaveCount(0);
    await expect(visualSurface.locator('[data-visual-primitive="MetricStrip"]')).toBeVisible();
    await expect(visualSurface).toContainText("137.7%");
    await expect(visualSurface).toContainText("1,447.59");

    await expectQuietHeader(signedInPage, { signedIn: true, label: "Lab 1.1 Phase 1 workspace" });
    await expectNoJargon(signedInPage, "Lab 1.1 Phase 1 workspace");

    // 2. Phase 1 4-step workflow: tag 1 row directly via #96 ComparisonTable, then remaining 3 in Step 1.
    await visualSurface.getByRole("button", { name: "Mark Net Income (Consolidated)" }).click();
    await expect(workspacePane.getByText("Tagged 1 lines")).toBeVisible();
    await workspacePane.getByRole("button", { name: "Tag Operating Cash Flow (OCF)" }).click();
    await workspacePane.getByRole("button", { name: "Tag Capital Expenditures (CapEx)" }).click();
    await workspacePane
      .getByRole("button", { name: "Tag Ending Cash & Restricted Cash (Cash Flow Statement)" })
      .click();
    await expect(workspacePane.getByText("Tagged 4 lines")).toBeVisible();

    // Deliberately submit CMG's classic errors first: claim payouts <= FCF + omit $35.4M restricted cash.
    await workspacePane.getByLabel("Headline Free Cash Flow ($M)").fill("1447.59");
    await workspacePane.getByRole("button", { name: "No, FCF covers payouts" }).click();
    await workspacePane.getByLabel("Balance sheet cash and restricted cash ($M)").fill("350.5");
    await workspacePane
      .getByRole("button", { name: /Payment timing \(working capital\) and non-cash charges/i })
      .click();

    // Step 3: Verdict + 3 pinned evidence pills.
    await workspacePane.getByRole("button", { name: "Mixed — Watch Closely" }).click();
    await workspacePane.getByRole("button", { name: /OCF \/ Net Income:/i }).click();
    await workspacePane.getByRole("button", { name: /Headline Free Cash Flow:/i }).click();
    await workspacePane.getByRole("button", { name: /Payout % of FCF:/i }).click();

    // Step 4: Falsifier + Commit.
    const falsifierText =
      "If Chipotle slows buybacks below Headline FCF for two straight years and rebuilds cash, I would move to Cash-Backed.";
    await workspacePane.getByLabel("What would change your call?").fill(falsifierText);
    await workspacePane.getByRole("button", { name: "Commit Decision Brief" }).click();

    // 3. Phase 2 defense: send flawed defense -> [ERR] blocker card + Class 1 lesson link + Revise Brief.
    await expect(tutorPane.getByRole("heading", { level: 2, name: "Defend Your Call" })).toBeVisible();
    const composer = tutorPane.getByLabel("Defense response");
    await composer.fill(
      "Chipotle's buybacks are fully covered by Free Cash Flow and its ending balance sheet cash is $350.5M.",
    );
    await tutorPane.getByRole("button", { name: "Send" }).click();

    const blockerAlert = tutorPane.getByRole("alert").first();
    await expect(blockerAlert).toBeVisible();
    await expect(blockerAlert.getByRole("link", { name: /Review Class 1 lesson/i })).toHaveAttribute(
      "href",
      /^\/learn\/session\.1_0/,
    );
    await expect(tutorPane.getByText("Decision Brief Saved")).toHaveCount(0);

    await expectNoJargon(signedInPage, "Lab 1.1 Phase 2 [ERR] blocker");

    // 4. Revise Brief -> fix restricted cash ($385.91M) & payout funding check -> re-commit.
    await blockerAlert.getByRole("button", { name: "Revise Brief" }).click();
    await expect(workspacePane.getByRole("button", { name: "Commit Decision Brief" })).toBeVisible();

    await workspacePane.getByRole("button", { name: "Yes, payouts exceed FCF" }).click();
    await workspacePane.getByLabel("Balance sheet cash and restricted cash ($M)").fill("385.91");
    await workspacePane.getByRole("button", { name: "Commit Decision Brief" }).click();

    // 5. Re-defend cleanly: 1 concise [OP] stress question, then final turn saves the Decision Brief.
    await expect(tutorPane.getByRole("heading", { level: 2, name: "Defend Your Call" })).toBeVisible();
    const turnsBeforeOp = await tutorPane.locator("article").count();
    await tutorPane
      .getByLabel("Defense response")
      .fill(
        "Corrected both checks: $350.5M cash plus $35.4M restricted cash reconciles to $385.9M, and $2,425.5M of buybacks exceeded $1,447.6M of Headline FCF.",
      );
    await tutorPane.getByRole("button", { name: "Send" }).click();

    // Wait for both learner + tutor turns to settle (zero active blockers, still in Phase 2 for 1 concise stress check).
    await expect(tutorPane.locator("article")).toHaveCount(turnsBeforeOp + 2);
    await expect(tutorPane.getByRole("status")).toHaveCount(0);
    await expect(tutorPane.getByRole("alert")).toHaveCount(0);
    await expect(tutorPane.getByRole("button", { name: "Send" })).toBeVisible();

    await tutorPane
      .getByLabel("Defense response")
      .fill(
        "I acknowledge buybacks exceeded Headline FCF and drew down cash; I am keeping Mixed — Watch Closely unless repurchases drop below FCF.",
      );
    await tutorPane.getByRole("button", { name: "Send" }).click();

    // Decision Brief Saved card appears with links to Lesson 1.05 and /progress.
    await expect(tutorPane.getByRole("heading", { level: 2, name: "Decision Brief Saved" })).toBeVisible();
    await expect(tutorPane.getByRole("link", { name: /Continue to Lesson 1\.05/i })).toHaveAttribute(
      "href",
      "/learn/session.1_05_accounting_inconsistencies",
    );

    await expectQuietHeader(signedInPage, { signedIn: true, label: "Lab 1.1 completed" });
    await expectNoJargon(signedInPage, "Lab 1.1 completed");
    const completedText = (await signedInPage.locator("#main-content").textContent()) ?? "";
    expect(completedText).not.toMatch(GAMIFICATION_RE);
    expect(completedText).not.toMatch(RAW_ID_RE);

    // 6. Navigate straight to /progress and verify the saved Decision Brief renders in the timeline.
    await tutorPane.getByRole("link", { name: "View Progress" }).click();
    await expect(signedInPage).toHaveURL(/\/progress$/);

    const briefsSection = signedInPage.getByTestId("progress-decision-briefs");
    await expect(briefsSection).toBeVisible();
    await expect(briefsSection).toContainText("CMG");
    const cards = briefsSection.getByTestId("decision-brief-card");
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText("Lab 1.1: Follow the Cash");
    await expect(cards.first()).toContainText("CMG vs LLY");
    await expect(cards.first()).toContainText("Mixed — Watch Closely");
    await expect(cards.first()).toContainText("137.65%");
    await expect(cards.first()).toContainText(falsifierText);

    await expectQuietHeader(signedInPage, { signedIn: true, label: "/progress after Lab 1.1" });
    await expectNoJargon(signedInPage, "/progress after Lab 1.1");
  });

  test("skipping optional Lab 1.1 records a neutral baseline_snapshot without fabricating opinions", async ({
    signedInPage,
  }) => {
    resetLearner();
    await unlockCurriculum(signedInPage);

    await signedInPage.goto(LAB_1_1_URL);
    await expect(
      signedInPage.getByRole("heading", { level: 1, name: "Choose your Anchor Company" }),
    ).toBeVisible();

    // Select Costco (COST), then reopen company picker and skip Lab 1.1 for now.
    await signedInPage.getByRole("button", { name: /Costco Wholesale/i }).click();
    await expect(signedInPage.getByTestId("lab-workspace-pane")).toBeVisible();

    await signedInPage.getByRole("button", { name: "Company: COST" }).click();
    await signedInPage.getByRole("button", { name: "Skip Lab 1.1 for now" }).click();

    await expect(signedInPage).toHaveURL(/\/learn\/session\.1_05_accounting_inconsistencies/);

    // Verify /api/labs/briefs persisted a neutral baseline_snapshot for COST vs NVDA.
    const briefsRes = await signedInPage.request.get(`${URLS.signedIn}/api/bff/api/labs/briefs`);
    expect(briefsRes.status()).toBe(200);
    const body = (await briefsRes.json()) as {
      anchor_company: { ticker: string } | null;
      briefs: Array<{
        lab_id: string;
        ticker: string;
        peer_ticker: string;
        verdict: { primary_call: string; is_baseline_snapshot: boolean };
      }>;
    };
    expect(body.anchor_company?.ticker).toBe("COST");
    expect(body.briefs).toHaveLength(1);
    expect(body.briefs[0].lab_id).toBe("lab.1_1");
    expect(body.briefs[0].ticker).toBe("COST");
    expect(body.briefs[0].peer_ticker).toBe("NVDA");
    expect(body.briefs[0].verdict.is_baseline_snapshot).toBe(true);
    expect(body.briefs[0].verdict.primary_call).toBe("baseline_snapshot");
  });
});
