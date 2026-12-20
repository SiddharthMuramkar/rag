/**
 * Issue #100 — Isolated v2 Mastery Test E2E:
 * - Disjoint Form A -> Form B retakes, exhibit_ready=false exclusion, and repeat flags only
 *   after both forms have been seen.
 * - Native #96 static A2UI model_task slider interaction in assessment mode with local-only
 *   state (zero /api/finance/compute, /api/lesson, /api/labs, or /api/dev/retrieval calls)
 *   and deterministic backend grading.
 * - Non-demoting interleaved_review miss: current lesson passes, earlier solid concept keeps
 *   level='solid' while resetting review_stage=0 and confidence=0.35 and writing an active
 *   misconception_ledger entry.
 * - Optional Review with Tutor handoff on a passed test: routes back to the earlier lesson
 *   (/learn/session.1_02_income_statements?concept=...&rung=...) with zero answer-key leakage
 *   and transitions misconception_ledger state from active -> reviewed.
 */
import { DatabaseSync } from "node:sqlite";

import { OFFLINE_MOCK_USER } from "../src/lib/auth/config";
import {
  assessmentIdFromUrl,
  createAttempt,
  expect,
  fetchAttempt,
  resetLearner,
  test,
  URLS,
  type Page,
  type Response,
} from "./fixtures";
import { expectNoJargon, expectQuietHeader } from "./helpers/chrome";
import { requireEnv } from "./support/env";

const SESSION_INCOME = "session.1_02_income_statements";
const OBJ_INCOME = "obj.1_02_income_statements";
const CONCEPT_EBIT = "concept.operating_income_ebit";
const CONCEPT_REVENUE = "concept.revenue_recognition";
const CONCEPT_COGS = "concept.cogs_and_gross_margin";

const SESSION_BALANCE = "session.1_03_balance_sheets";
const OBJ_BALANCE = "obj.1_03_balance_sheets";
const CONCEPT_BS = "concept.balance_sheet";
const CONCEPT_DEBT = "concept.debt_vs_equity";
const CONCEPT_WC = "concept.working_capital";

const RAW_ID_RE = /\b(?:concept|obj|item|beat|session|track)\.[a-z0-9_]/i;
const SCORE_RE = /\d\s*%|\bscore\b|\bpoints?\b|\b\d+\s*\/\s*\d+\b/i;
const FORBIDDEN_TEST_API_RE = /\/api\/(?:finance\/compute|lesson|labs|dev\/retrieval)\b/;

interface ItemPoolRow {
  item_id: string;
  item_type: string;
  objective_id: string;
  concept_ids_json: string;
  payload_json: string;
  reviewed: number;
  active: number;
  created_at: string;
  updated_at: string;
}

function withE2eDb<T>(run: (db: DatabaseSync) => T): T {
  const dbPath = requireEnv("PLAYWRIGHT_DATABASE_PATH");
  const db = new DatabaseSync(dbPath, { timeout: 5_000, enableForeignKeyConstraints: true });
  try {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = run(db);
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  } finally {
    db.close();
  }
}

function snapshotItemPool(objectiveIds: readonly string[]): ItemPoolRow[] {
  return withE2eDb((db) => {
    const placeholders = objectiveIds.map(() => "?").join(", ");
    const stmt = db.prepare(
      `SELECT item_id, item_type, objective_id, concept_ids_json, payload_json, reviewed, active, created_at, updated_at
       FROM item_pool WHERE objective_id IN (${placeholders})`,
    );
    return stmt.all(...objectiveIds) as unknown as ItemPoolRow[];
  });
}

function restoreItemPool(objectiveIds: readonly string[], rows: readonly ItemPoolRow[]): void {
  withE2eDb((db) => {
    const placeholders = objectiveIds.map(() => "?").join(", ");
    db.prepare(`DELETE FROM item_pool WHERE objective_id IN (${placeholders})`).run(...objectiveIds);
    const insert = db.prepare(
      `INSERT INTO item_pool (
        item_id, item_type, objective_id, concept_ids_json, payload_json,
        reviewed, active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const row of rows) {
      insert.run(
        row.item_id,
        row.item_type,
        row.objective_id,
        row.concept_ids_json,
        row.payload_json,
        row.reviewed,
        row.active,
        row.created_at,
        row.updated_at,
      );
    }
  });
}

function replaceObjectivePool(objectiveId: string, payloads: readonly Record<string, unknown>[]): void {
  const now = "2026-04-01T10:00:00Z";
  withE2eDb((db) => {
    db.prepare("DELETE FROM item_pool WHERE objective_id = ?").run(objectiveId);
    const insert = db.prepare(
      `INSERT INTO item_pool (
        item_id, item_type, objective_id, concept_ids_json, payload_json,
        reviewed, active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?)`,
    );
    for (const payload of payloads) {
      insert.run(
        String(payload.item_id),
        String(payload.item_type),
        objectiveId,
        JSON.stringify(payload.concept_ids),
        JSON.stringify(payload),
        now,
        now,
      );
    }
  });
}

function makeMcPayload(params: {
  itemId: string;
  objectiveId: string;
  conceptId: string;
  prompt: string;
  correctLabel: string;
  wrongLabel: string;
  explanation: string;
  misconception: string;
  formGroup: "A" | "B" | "shared";
  exhibitReady?: boolean;
}): Record<string, unknown> {
  return {
    item_id: params.itemId,
    item_type: "multiple_choice",
    objective_id: params.objectiveId,
    concept_ids: [params.conceptId],
    prompt: params.prompt,
    explanation: params.explanation,
    options: [
      { option_id: "opt_a", label: params.correctLabel },
      { option_id: "opt_b", label: params.wrongLabel },
    ],
    correct_option_id: "opt_a",
    distractors: [
      {
        option_id: "opt_b",
        label: params.wrongLabel,
        misconception: params.misconception,
        remediation_concept_id: params.conceptId,
      },
    ],
    reviewed: true,
    active: true,
    form_group: params.formGroup,
    exhibit_ready: params.exhibitReady ?? true,
    provenance: "diversified_authored",
  };
}

function makeStaticA2uiModelTaskPayload(params: {
  itemId: string;
  objectiveId: string;
  conceptId: string;
  formGroup: "A" | "B" | "shared";
}): Record<string, unknown> {
  return {
    item_id: params.itemId,
    item_type: "model_task",
    objective_id: params.objectiveId,
    concept_ids: [params.conceptId],
    prompt:
      "Set cost of goods sold so operating profit reaches $35m when revenue is $100m and selling expenses are $20m.",
    explanation: "Revenue of $100m minus $45m in cost of goods sold and $20m in selling expenses equals $35m.",
    initial_props: {
      surface: {
        surface_id: "surf.e2e_ebit_task",
        catalog_id: "diversified.v2",
        mode: "assessment",
        title: "Operating profit check",
        components: [
          {
            component: "VisualStage",
            id: "stage",
            title: "Operating profit check",
            subtitle: "Adjust expenses to hit the target.",
            mode: "assessment",
            children: ["kpis", "controls"],
          },
          {
            component: "MetricStrip",
            id: "kpis",
            items: [
              {
                label: "Starting operating income",
                value: { "@path": "/computed/operating_income" },
                delta: null,
                unit: "$m",
                tone: "neutral",
              },
            ],
          },
          {
            component: "ControlGroup",
            id: "controls",
            title: "Adjust expenses",
            controls: [
              {
                control_id: "cogs",
                control_kind: "slider",
                label: "Cost of goods sold",
                binding: { "@path": "/inputs/cogs" },
                min_value: 0,
                max_value: 100,
                step: 1,
                unit: "$m",
                options: [],
              },
            ],
          },
        ],
        data_model: [
          { path: "/inputs/cogs", value: 60 },
          { path: "/computed/operating_income", value: 20 },
        ],
      },
      calculator: {
        operation: "income_statement",
        base_params: { revenue: 100, cogs: 60, sga: 20 },
        input_param_map: { "/inputs/cogs": "cogs" },
        unit_scale: "$m",
      },
    },
    expected_assertions: {
      "/computed/operating_income": 35,
      "/inputs/cogs": 45,
    },
    tolerance: 0.5,
    remediation_concept_id: params.conceptId,
    reviewed: true,
    active: true,
    form_group: params.formGroup,
    exhibit_ready: true,
    provenance: "diversified_authored",
  };
}

function waitForSave(page: Page, assessmentId: string, itemId: string): Promise<Response> {
  const savePath = `/api/bff/api/assessment/${encodeURIComponent(assessmentId)}/save`;
  return page.waitForResponse((res) => {
    if (res.request().method() !== "POST" || new URL(res.url()).pathname !== savePath) return false;
    const body = res.request().postDataJSON() as Record<string, unknown> | null;
    return body !== null && body.item_id === itemId;
  });
}

async function selectMcOption(page: Page, assessmentId: string, itemId: string, optionLabel: string): Promise<void> {
  const question = page.getByTestId("test-question").filter({ visible: true });
  await expect(question).toHaveAttribute("aria-labelledby", `question-${itemId}`);
  const radio = question.getByRole("radio", { name: optionLabel, exact: true });
  const save = waitForSave(page, assessmentId, itemId);
  await radio.click();
  const res = await save;
  expect(res.ok(), `save MC ${itemId}: HTTP ${res.status()}`).toBe(true);
  await expect(radio).toBeChecked();
}

async function submitOpenTest(page: Page, assessmentId: string): Promise<void> {
  const submitPath = `/api/bff/api/assessment/${encodeURIComponent(assessmentId)}/submit`;
  const pending = page.waitForResponse(
    (res) => res.request().method() === "POST" && new URL(res.url()).pathname === submitPath,
  );
  await page.getByRole("button", { name: "Finish test", exact: true }).click();
  const res = await pending;
  expect(res.ok(), `submit ${assessmentId}: HTTP ${res.status()}`).toBe(true);
  await expect(page.getByTestId("test-result").filter({ visible: true })).toBeVisible();
}

async function chromeText(page: Page): Promise<string> {
  return page.getByRole("main").evaluate((main) => {
    const copy = main.cloneNode(true) as HTMLElement;
    copy.querySelectorAll("[data-course-content]").forEach((node) => node.remove());
    return copy.textContent ?? "";
  });
}

test.describe.configure({ mode: "serial" });

test.describe("isolated v2 short test: Form A/B, static A2UI model_task, non-demoting review, tutor handoff", () => {
  let originalPool: ItemPoolRow[] = [];

  test.beforeAll(() => {
    originalPool = snapshotItemPool([OBJ_INCOME, OBJ_BALANCE]);
  });

  test.afterAll(() => {
    restoreItemPool([OBJ_INCOME, OBJ_BALANCE], originalPool);
  });

  test("serves disjoint Form A -> Form B -> repeated Form A, runs static A2UI slider locally with zero banned network calls", async ({
    signedInPage,
  }) => {
    resetLearner();

    const unlock = await signedInPage.request.put(`${URLS.signedIn}/api/bff/api/curriculum/preferences`, {
      data: { unlock_all: true },
    });
    expect(unlock.status(), "unlock lessons").toBe(200);

    replaceObjectivePool(OBJ_INCOME, [
      makeMcPayload({
        itemId: "item.e2e_v2_a1",
        objectiveId: OBJ_INCOME,
        conceptId: CONCEPT_REVENUE,
        prompt: "A software firm collects $120 upfront for a full-year subscription. How much revenue is recorded in month one?",
        correctLabel: "$10 earned in month one",
        wrongLabel: "All $120 collected upfront",
        explanation: "Revenue is recorded as the service is delivered over the year, so one-twelfth ($10) belongs to month one.",
        misconception: "Counted upfront cash collection as immediate revenue.",
        formGroup: "A",
      }),
      makeMcPayload({
        itemId: "item.e2e_v2_a2",
        objectiveId: OBJ_INCOME,
        conceptId: CONCEPT_COGS,
        prompt: "Which expense reduces revenue directly to arrive at gross profit?",
        correctLabel: "Direct production costs",
        wrongLabel: "Interest on bank loans",
        explanation: "Gross profit subtracts direct production costs from revenue before operating or financing expenses.",
        misconception: "Mixed financing interest into direct production costs.",
        formGroup: "A",
      }),
      makeStaticA2uiModelTaskPayload({
        itemId: "item.e2e_v2_a3_visual",
        objectiveId: OBJ_INCOME,
        conceptId: CONCEPT_EBIT,
        formGroup: "A",
      }),
      makeMcPayload({
        itemId: "item.e2e_v2_unready",
        objectiveId: OBJ_INCOME,
        conceptId: CONCEPT_REVENUE,
        prompt: "Draft question that must never be served.",
        correctLabel: "Hidden right option",
        wrongLabel: "Hidden wrong option",
        explanation: "Not ready for learners.",
        misconception: "Hidden misconception.",
        formGroup: "A",
        exhibitReady: false,
      }),
      makeMcPayload({
        itemId: "item.e2e_v2_b1",
        objectiveId: OBJ_INCOME,
        conceptId: CONCEPT_REVENUE,
        prompt: "A bakery delivers catering in April and collects payment in May. When is the revenue recorded?",
        correctLabel: "In April when delivered",
        wrongLabel: "In May when cash arrives",
        explanation: "Accrual accounting records revenue when goods are delivered rather than when cash is collected.",
        misconception: "Waited for cash receipt instead of delivery.",
        formGroup: "B",
      }),
      makeMcPayload({
        itemId: "item.e2e_v2_b2",
        objectiveId: OBJ_INCOME,
        conceptId: CONCEPT_COGS,
        prompt: "A retailer sells jackets for $200 that cost $110 to buy. What is gross profit per jacket?",
        correctLabel: "$90 gross profit",
        wrongLabel: "$200 gross profit",
        explanation: "Gross profit is selling price ($200) minus direct merchandise cost ($110), which is $90.",
        misconception: "Left out direct merchandise cost from gross profit.",
        formGroup: "B",
      }),
      makeMcPayload({
        itemId: "item.e2e_v2_b3",
        objectiveId: OBJ_INCOME,
        conceptId: CONCEPT_EBIT,
        prompt: "Operating profit is measured before which of the following items?",
        correctLabel: "Interest and income taxes",
        wrongLabel: "Staff salaries and rent",
        explanation: "Operating profit reflects core business earnings after operating expenses, before interest and taxes.",
        misconception: "Excluded core operating salaries and rent from operating profit.",
        formGroup: "B",
      }),
    ]);

    const forbiddenRequests: string[] = [];
    signedInPage.on("request", (req) => {
      if (FORBIDDEN_TEST_API_RE.test(req.url())) {
        forbiddenRequests.push(`${req.method()} ${req.url()}`);
      }
    });

    // Attempt 1: Form A (disjoint, exhibit_ready=false excluded, zero repeat notice)
    const attempt1Id = await createAttempt(signedInPage.request, SESSION_INCOME);
    const attempt1 = await fetchAttempt(signedInPage.request, attempt1Id);
    const formAIds = attempt1.items.map((item) => item.item_id);
    expect(formAIds).not.toContain("item.e2e_v2_unready");
    expect(new Set(formAIds)).toEqual(new Set(["item.e2e_v2_a1", "item.e2e_v2_a2", "item.e2e_v2_a3_visual"]));
    expect(attempt1.has_repeated_items).toBe(false);

    await signedInPage.goto(`/test/${encodeURIComponent(attempt1Id)}`);
    await expectQuietHeader(signedInPage, { signedIn: true, label: "v2 Form A test" });
    await expect(signedInPage.getByTestId("repeat-items-notice")).toHaveCount(0);
    await expect(signedInPage.getByText("Seen before", { exact: true })).toHaveCount(0);

    // Answer Form A: miss a1, pass a2, pass native #96 static A2UI slider task a3_visual (COGS -> 45)
    for (const [idx, item] of attempt1.items.entries()) {
      await expect(signedInPage.getByText(`Question ${idx + 1} of ${attempt1.items.length}`, { exact: true })).toBeVisible();
      if (item.item_id === "item.e2e_v2_a1") {
        await selectMcOption(signedInPage, attempt1Id, item.item_id, "All $120 collected upfront");
      } else if (item.item_id === "item.e2e_v2_a2") {
        await selectMcOption(signedInPage, attempt1Id, item.item_id, "Direct production costs");
      } else if (item.item_id === "item.e2e_v2_a3_visual") {
        const slot = signedInPage.getByTestId("static-visual-task");
        await expect(slot).toBeVisible();
        await expect(slot).toHaveAttribute("data-surface-mode", "assessment");

        const stage = slot.locator('[data-visual-primitive="VisualStage"]');
        await expect(stage).toBeVisible();
        await expect(stage).toHaveAttribute("data-visual-mode", "assessment");
        await expect(stage).toHaveAttribute("data-interactive", "true");

        const slider = slot.getByRole("slider", { name: "Cost of goods sold", exact: true });
        await expect(slider).toHaveValue("60");

        const save = waitForSave(signedInPage, attempt1Id, item.item_id);
        await slider.fill("45");
        const saveRes = await save;
        expect(saveRes.ok(), "static visual task draft save").toBe(true);
        const savedPayload = saveRes.request().postDataJSON() as { answer?: { inputs?: Record<string, unknown> } };
        expect(savedPayload.answer?.inputs?.["/inputs/cogs"]).toBe(45);
        await expect(slider).toHaveValue("45");
        await expectNoJargon(signedInPage, "v2 static A2UI model_task");
      }
      if (idx < attempt1.items.length - 1) {
        await signedInPage.getByRole("button", { name: "Next", exact: true }).click();
      }
    }

    await submitOpenTest(signedInPage, attempt1Id);
    const result1 = signedInPage.getByTestId("test-result");
    await expect(result1.locator('section[data-result="review"]')).toBeVisible();
    // Deterministic grader passed the static A2UI visual task (COGS=45 -> EBIT=35) and missed a1
    await expect(result1.locator('[data-feedback="correct"]')).toHaveCount(2);
    await expect(result1.locator('[data-feedback="missed"]')).toHaveCount(1);
    await expect(result1.getByRole("button", { name: "Review with Tutor" }).first()).toBeVisible();
    expect(await result1.innerText()).not.toMatch(RAW_ID_RE);
    expect(await chromeText(signedInPage)).not.toMatch(SCORE_RE);
    await expectNoJargon(signedInPage, "v2 Form A review result");

    // Attempt 2: click "Take the test again" -> disjoint Form B, STILL zero repeat flags!
    await result1.getByRole("button", { name: "Take the test again", exact: true }).click();
    await expect(signedInPage).toHaveURL(/\/test\/[^/?#]+$/);
    await expect(signedInPage).not.toHaveURL(new RegExp(`${attempt1Id}$`));
    const attempt2Id = assessmentIdFromUrl(signedInPage.url());
    const attempt2 = await fetchAttempt(signedInPage.request, attempt2Id);
    const formBIds = attempt2.items.map((item) => item.item_id);

    expect(formBIds.filter((id) => formAIds.includes(id))).toEqual([]);
    expect(new Set(formBIds)).toEqual(new Set(["item.e2e_v2_b1", "item.e2e_v2_b2", "item.e2e_v2_b3"]));
    expect(attempt2.has_repeated_items).toBe(false);
    await expect(signedInPage.getByTestId("repeat-items-notice")).toHaveCount(0);
    await expect(signedInPage.getByText("Seen before", { exact: true })).toHaveCount(0);

    // Fail Attempt 2 so we can verify Attempt 3 triggers repeat disclosure after BOTH forms seen
    for (const [idx, item] of attempt2.items.entries()) {
      const label =
        item.item_id === "item.e2e_v2_b1"
          ? "In May when cash arrives"
          : item.item_id === "item.e2e_v2_b2"
            ? "$90 gross profit"
            : "Interest and income taxes";
      await selectMcOption(signedInPage, attempt2Id, item.item_id, label);
      if (idx < attempt2.items.length - 1) {
        await signedInPage.getByRole("button", { name: "Next", exact: true }).click();
      }
    }
    await submitOpenTest(signedInPage, attempt2Id);
    await expect(signedInPage.locator('section[data-result="review"]')).toBeVisible();

    // Attempt 3: BOTH Form A and Form B seen -> repeat notice and "Seen before" chip now appear!
    await signedInPage.getByRole("button", { name: "Take the test again", exact: true }).click();
    await expect(signedInPage).toHaveURL(/\/test\/[^/?#]+$/);
    await expect(signedInPage).not.toHaveURL(new RegExp(`${attempt2Id}$`));
    const attempt3Id = assessmentIdFromUrl(signedInPage.url());
    const attempt3 = await fetchAttempt(signedInPage.request, attempt3Id);
    expect(attempt3.has_repeated_items).toBe(true);
    await expect(signedInPage.getByTestId("repeat-items-notice")).toBeVisible();
    await expect(signedInPage.getByText("Seen before", { exact: true })).toBeVisible();
    await expectNoJargon(signedInPage, "v2 Form A repeat attempt");

    // Zero remote finance compute, tutor lesson, lab, or retrieval calls across all 3 test flows
    expect(forbiddenRequests, "isolated test page must make zero tutor/compute/lab/retrieval requests").toEqual([]);
  });

  test("missed interleaved_review never fails current lesson or demotes solid mastery, and passed-test Review with Tutor routes to earlier lesson without answer key", async ({
    signedInPage,
  }) => {
    resetLearner();

    const unlock = await signedInPage.request.put(`${URLS.signedIn}/api/bff/api/curriculum/preferences`, {
      data: { unlock_all: true },
    });
    expect(unlock.status(), "unlock lessons").toBe(200);

    // Seed clean exhibit_ready items for earlier lesson (1_02) and current lesson (1_03)
    replaceObjectivePool(OBJ_INCOME, [
      makeMcPayload({
        itemId: "item.0_e2e_v2_earlier_ebit",
        objectiveId: OBJ_INCOME,
        conceptId: CONCEPT_EBIT,
        prompt: "Earlier check: which subtotal measures core profit before interest and income taxes?",
        correctLabel: "Operating profit",
        wrongLabel: "Cash from financing",
        explanation: "Operating profit captures earnings from core operations before interest expense and taxes.",
        misconception: "Confused financing cash flows with core operating profit.",
        formGroup: "shared",
      }),
    ]);

    replaceObjectivePool(OBJ_BALANCE, [
      makeMcPayload({
        itemId: "item.e2e_v2_bs1",
        objectiveId: OBJ_BALANCE,
        conceptId: CONCEPT_BS,
        prompt: "What does a balance sheet always equal on its two sides?",
        correctLabel: "Assets equal liabilities plus equity",
        wrongLabel: "Revenue equals expenses plus dividends",
        explanation: "Every resource a company owns is funded by either creditors (liabilities) or owners (equity).",
        misconception: "Mixed income statement flows into the balance sheet identity.",
        formGroup: "shared",
      }),
      makeMcPayload({
        itemId: "item.e2e_v2_bs2",
        objectiveId: OBJ_BALANCE,
        conceptId: CONCEPT_DEBT,
        prompt: "Which claim carries a contractual obligation to pay fixed interest and principal?",
        correctLabel: "Debt obligations",
        wrongLabel: "Common shares",
        explanation: "Lenders hold contractual debt claims, whereas common shareholders hold residual ownership.",
        misconception: "Treated common shares as a contractual debt claim.",
        formGroup: "shared",
      }),
      makeMcPayload({
        itemId: "item.e2e_v2_bs3",
        objectiveId: OBJ_BALANCE,
        conceptId: CONCEPT_WC,
        prompt: "Which pair of items belongs inside day-to-day working capital?",
        correctLabel: "Inventory and accounts payable",
        wrongLabel: "Factory land and long-term bonds",
        explanation: "Working capital tracks short-term operating assets and liabilities such as inventory and payables.",
        misconception: "Included long-term capital items inside short-term working capital.",
        formGroup: "shared",
      }),
    ]);

    // Seed overdue solid mastery for concept.operating_income_ebit (review_stage=2, confidence=0.95)
    withE2eDb((db) => {
      db.prepare(
        `INSERT INTO mastery (
          user_id, concept_id, level, confidence, last_seen, decay_due_at, evidence_count, review_stage
        ) VALUES (?, ?, 'solid', 0.95, '2026-01-01T10:00:00Z', '2026-01-10T10:00:00Z', 4, 2)
        ON CONFLICT(user_id, concept_id) DO UPDATE SET
          level = excluded.level,
          confidence = excluded.confidence,
          last_seen = excluded.last_seen,
          decay_due_at = excluded.decay_due_at,
          evidence_count = excluded.evidence_count,
          review_stage = excluded.review_stage`,
      ).run(OFFLINE_MOCK_USER.id, CONCEPT_EBIT);
    });

    const forbiddenBeforeHandoff: string[] = [];
    let allowLessonNavigation = false;
    signedInPage.on("request", (req) => {
      if (!allowLessonNavigation && FORBIDDEN_TEST_API_RE.test(req.url())) {
        forbiddenBeforeHandoff.push(`${req.method()} ${req.url()}`);
      }
    });

    const assessmentId = await createAttempt(signedInPage.request, SESSION_BALANCE);
    const attempt = await fetchAttempt(signedInPage.request, assessmentId);
    expect(attempt.items).toHaveLength(4);
    expect(attempt.items.slice(0, 3).every((it) => !it.is_interleaved_review)).toBe(true);
    expect(attempt.items[3]?.item_id).toBe("item.0_e2e_v2_earlier_ebit");
    expect(attempt.items[3]?.is_interleaved_review).toBe(true);

    await signedInPage.goto(`/test/${encodeURIComponent(assessmentId)}`);
    await expect(signedInPage.getByTestId("earlier-lesson-divider")).toBeVisible();

    // Answer all 3 current-lesson questions right, miss the separated earlier-lesson check
    const answersByItemId: Record<string, string> = {
      "item.e2e_v2_bs1": "Assets equal liabilities plus equity",
      "item.e2e_v2_bs2": "Debt obligations",
      "item.e2e_v2_bs3": "Inventory and accounts payable",
      "item.0_e2e_v2_earlier_ebit": "Cash from financing",
    };

    for (const [idx, item] of attempt.items.entries()) {
      if (item.is_interleaved_review) {
        await expect(signedInPage.getByText("From an earlier lesson", { exact: true }).first()).toBeVisible();
        await expect(
          signedInPage.getByText(
            "A quick check from an earlier lesson. Missing it won't hold you back from passing this lesson.",
            { exact: true },
          ),
        ).toBeVisible();
      }
      await selectMcOption(signedInPage, assessmentId, item.item_id, answersByItemId[item.item_id]!);
      if (idx < attempt.items.length - 1) {
        await signedInPage.getByRole("button", { name: "Next", exact: true }).click();
      }
    }

    await submitOpenTest(signedInPage, assessmentId);

    // 1. Current lesson still PASSES despite missing interleaved_review
    const result = signedInPage.getByTestId("test-result");
    await expect(result.locator('section[data-result="passed"]')).toBeVisible();
    await expect(result.getByRole("heading", { name: "You passed", level: 2 })).toBeVisible();
    expect(forbiddenBeforeHandoff).toEqual([]);

    // 2. Earlier concept stays 'solid', review_stage resets to 0, confidence=0.35, active misconception logged
    const dbAfterSubmit = withE2eDb((db) => {
      const mastery = db
        .prepare("SELECT level, confidence, review_stage FROM mastery WHERE user_id = ? AND concept_id = ?")
        .get(OFFLINE_MOCK_USER.id, CONCEPT_EBIT) as { level: string; confidence: number; review_stage: number } | undefined;
      const misconceptions = db
        .prepare("SELECT state, source_id FROM misconception_ledger WHERE user_id = ? AND concept_id = ?")
        .all(OFFLINE_MOCK_USER.id, CONCEPT_EBIT) as Array<{ state: string; source_id: string }>;
      return { mastery, misconceptions };
    });
    expect(dbAfterSubmit.mastery).toEqual({ level: "solid", confidence: 0.35, review_stage: 0 });
    expect(dbAfterSubmit.misconceptions).toEqual([{ state: "active", source_id: "item.0_e2e_v2_earlier_ebit" }]);

    // 3. Passed result still offers Optional Review with Tutor routing back to earlier lesson
    const optionalReviewList = result.getByRole("list", { name: "Optional review with the tutor" });
    await expect(optionalReviewList).toBeVisible();
    await expect(optionalReviewList).toContainText("From an earlier lesson:");
    expect(await result.innerText()).not.toMatch(RAW_ID_RE);
    expect(await chromeText(signedInPage)).not.toMatch(SCORE_RE);
    await expectNoJargon(signedInPage, "v2 passed result with optional review");

    // 4. Click "Review with Tutor" -> POST /review-handoff (no answer key) -> navigate to earlier lesson
    const handoffPath = `/api/bff/api/assessment/${encodeURIComponent(assessmentId)}/review-handoff`;
    const handoffPromise = signedInPage.waitForResponse(
      (res) => res.request().method() === "POST" && new URL(res.url()).pathname === handoffPath,
    );
    allowLessonNavigation = true;
    await optionalReviewList.getByRole("button", { name: "Review with Tutor" }).click();

    const handoffRes = await handoffPromise;
    expect(handoffRes.status()).toBe(200);
    const handoffJson = (await handoffRes.json()) as {
      reviewed_count: number;
      handoff: {
        concept_id: string;
        target_session_id: string;
        target_rung: number;
        is_earlier_lesson: boolean;
      };
    };
    expect(handoffJson.reviewed_count).toBe(1);
    expect(handoffJson.handoff.concept_id).toBe(CONCEPT_EBIT);
    expect(handoffJson.handoff.target_session_id).toBe(SESSION_INCOME);
    expect(handoffJson.handoff.is_earlier_lesson).toBe(true);
    const handoffSerialized = JSON.stringify(handoffJson);
    expect(handoffSerialized).not.toContain("correct_option_id");
    expect(handoffSerialized).not.toContain("Operating profit captures earnings");

    // Verify navigation landed on the earlier lesson with concept + rung params and no answer key
    await expect(signedInPage).toHaveURL(new RegExp(`/learn/${SESSION_INCOME}\\?`));
    const landedUrl = new URL(signedInPage.url());
    expect(landedUrl.pathname).toBe(`/learn/${SESSION_INCOME}`);
    expect(landedUrl.searchParams.get("concept")).toBe(CONCEPT_EBIT);
    expect(landedUrl.searchParams.get("rung")).toBe(String(handoffJson.handoff.target_rung));
    expect(landedUrl.searchParams.has("answer")).toBe(false);
    expect(landedUrl.searchParams.has("correct_option_id")).toBe(false);

    // 5. Misconception ledger transitioned from active -> reviewed
    const dbAfterHandoff = withE2eDb((db) => {
      return db
        .prepare("SELECT state, source_id FROM misconception_ledger WHERE user_id = ? AND concept_id = ?")
        .all(OFFLINE_MOCK_USER.id, CONCEPT_EBIT) as Array<{ state: string; source_id: string }>;
    });
    expect(dbAfterHandoff).toEqual([{ state: "reviewed", source_id: "item.0_e2e_v2_earlier_ebit" }]);
  });
});
