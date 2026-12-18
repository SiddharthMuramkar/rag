/**
 * Test-only answer keys for e2e specs. Never imported by app code.
 *
 * - Short-test items: the authored key in content/items/track_*_items.json, looked up by item_id.
 * - Lesson checks: the live LessonState read through the signed-in BFF, answered the way the
 *   backend's deterministic grader accepts (agent/checks.py).
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { APIRequestContext, APIResponse } from "@playwright/test";

import type { AssessmentAttemptView, LessonState } from "@/generated/api";
import type { CheckQuestion } from "@/generated/domain";

import { CONTENT_DIR } from "./content";
import { requireEnv } from "./env";

export type AnswerMode = "correct" | "wrong";

/** What a learner must enter for one item, by item type. */
export type ItemAnswerKey =
  | { itemType: "multiple_choice"; itemId: string; correctLabel: string; wrongLabel: string }
  | { itemType: "numeric"; itemId: string; expected: number; tolerance: number; unit: string }
  | { itemType: "classification"; itemId: string; mapping: Record<string, string>; categories: string[] }
  | { itemType: "interpretation"; itemId: string; rubricText: string }
  | { itemType: "model_task"; itemId: string };

/** A lesson check answer: tap a choice, or type text. */
export type CheckAnswer = { choice: string } | { text: string };

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isString = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isArray = (value: unknown): value is unknown[] => Array.isArray(value);
const isStringArray = (value: unknown): value is string[] => isArray(value) && value.every(isString);

function need<T>(record: JsonRecord, key: string, guard: (value: unknown) => value is T, where: string): T {
  const value = record[key];
  if (!guard(value)) throw new Error(`Unexpected item shape: ${where}.${key} = ${JSON.stringify(value)}`);
  return value;
}

let itemsById: Map<string, JsonRecord> | undefined;

function authoredItems(): Map<string, JsonRecord> {
  if (itemsById) return itemsById;
  const dir = path.join(CONTENT_DIR, "items");
  const files = readdirSync(dir)
    .filter((name) => /^track_\d+_items\.json$/.test(name))
    .sort();
  if (files.length === 0) throw new Error(`No track_*_items.json files under ${dir}`);
  const byId = new Map<string, JsonRecord>();
  for (const name of files) {
    const file = path.join(dir, name);
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!isRecord(parsed)) throw new Error(`Expected a JSON object in ${file}`);
    for (const item of need(parsed, "items", isArray, file)) {
      if (!isRecord(item)) throw new Error(`Unexpected item entry in ${file}`);
      const itemId = need(item, "item_id", isString, file);
      if (byId.has(itemId)) throw new Error(`Duplicate item_id ${itemId} in ${file}`);
      byId.set(itemId, item);
    }
  }
  itemsById = byId;
  return byId;
}

/** The authored answer key for one item (content/items), by item_id. */
export function itemAnswerKey(itemId: string): ItemAnswerKey {
  const item = authoredItems().get(itemId);
  if (!item) throw new Error(`No authored item ${itemId} under content/items.`);
  const where = `item ${itemId}`;
  const itemType = need(item, "item_type", isString, where);
  switch (itemType) {
    case "multiple_choice": {
      const options = need(item, "options", isArray, where).map((option) => {
        if (!isRecord(option)) throw new Error(`Unexpected option in ${where}`);
        return { id: need(option, "option_id", isString, where), label: need(option, "label", isString, where) };
      });
      const correctId = need(item, "correct_option_id", isString, where);
      const correct = options.find((option) => option.id === correctId);
      const wrong = options.find((option) => option.id !== correctId);
      if (!correct || !wrong) throw new Error(`${where} needs its correct option and one wrong option.`);
      return { itemType, itemId, correctLabel: correct.label, wrongLabel: wrong.label };
    }
    case "numeric":
      return {
        itemType,
        itemId,
        expected: need(item, "expected_value", isNumber, where),
        tolerance: need(item, "tolerance", isNumber, where),
        unit: need(item, "unit", isString, where),
      };
    case "classification": {
      const raw = need(item, "expected_mapping", isRecord, where);
      const mapping: Record<string, string> = {};
      for (const [row, group] of Object.entries(raw)) {
        if (!isString(group)) throw new Error(`${where} maps "${row}" to a non-string group.`);
        mapping[row] = group;
      }
      return { itemType, itemId, mapping, categories: need(item, "categories", isStringArray, where) };
    }
    case "interpretation": {
      // The offline rubric grader awards a criterion when the answer covers its key words, so the
      // criterion descriptions together are a full-credit answer.
      const descriptions = need(item, "rubric", isArray, where).map((criterion) => {
        if (!isRecord(criterion)) throw new Error(`Unexpected rubric criterion in ${where}`);
        return need(criterion, "description", isString, where);
      });
      if (descriptions.length === 0) throw new Error(`${where} has an empty rubric.`);
      return { itemType, itemId, rubricText: descriptions.join(" ") };
    }
    case "model_task":
      return { itemType, itemId };
    default:
      throw new Error(`Unknown item_type "${itemType}" for ${where}.`);
  }
}

/** Typed text for a written answer that the offline rubric grader scores as not yet. */
export const WRONG_WRITTEN_ANSWER = "No idea.";

/** A numeric answer well outside the tolerance band. */
export function wrongNumber(key: { expected: number; tolerance: number }): number {
  return key.expected + Math.max(1000, Math.abs(key.expected)) + key.tolerance;
}

/** A group other than the expected one, for a wrong classification row. */
export function wrongGroup(categories: readonly string[], expected: string): string {
  const other = categories.find((group) => group !== expected);
  if (!other) throw new Error(`No wrong group available besides "${expected}".`);
  return other;
}

// ---- Lesson checks (mirrors agent/checks.py) ----------------------------------------------

const STOP_WORDS = new Set(
  (
    "the and for that this with from into your what when where why how are was were has have not " +
    "can its you all only more less than because about there their they"
  ).split(" "),
);

function checkTokens(text: string): Set<string> {
  const raw = text.toLowerCase().match(/[a-z0-9]+(?:\.[0-9]+)?%?/g) ?? [];
  return new Set(raw.filter((token) => token.length >= 2 && !STOP_WORDS.has(token)));
}

/** The choice the grader treats as right: most word overlap with expected_idea, first wins ties. */
export function expectedChoice(check: Pick<CheckQuestion, "choices" | "expected_idea">): string | null {
  const choices = check.choices;
  if (!choices || choices.length === 0) return null;
  const expected = checkTokens(check.expected_idea);
  if (expected.size === 0) return choices[0];
  let bestIndex = 0;
  let bestScore = -1;
  choices.forEach((choice, index) => {
    const tokens = checkTokens(choice);
    if (tokens.size === 0) return;
    const overlap = [...expected].filter((token) => tokens.has(token)).length / expected.size;
    if (overlap > bestScore) {
      bestScore = overlap;
      bestIndex = index;
    }
  });
  return choices[bestIndex];
}

/** A passing answer for one check: the expected choice, or the expected idea typed out. */
export function passingCheckAnswer(check: Pick<CheckQuestion, "choices" | "expected_idea">): CheckAnswer {
  const choice = expectedChoice(check);
  return choice !== null ? { choice } : { text: check.expected_idea };
}

/** The check the grader will use next: the latest tutor turn's during a detour, else the current step's. */
export function activeCheck(state: LessonState): CheckQuestion | null {
  const latest = state.turns.at(-1);
  if (state.active_remediation) return latest?.tutor_turn.check ?? null;
  const beat = state.lesson.beats.find((candidate) => candidate.beat_id === state.progress.current_beat_id);
  return beat?.check ?? null;
}

// ---- BFF reads (signed-in server) ------------------------------------------------------------

/** Absolute signed-in BFF URL for a backend path ("/api/curriculum" -> ".../api/bff/api/curriculum"). */
export function signedInBffUrl(apiPath: string): string {
  return `${requireEnv("PLAYWRIGHT_SIGNED_IN_URL")}/api/bff${apiPath}`;
}

async function readJson(res: APIResponse, what: string): Promise<JsonRecord> {
  if (!res.ok()) throw new Error(`${what} failed: HTTP ${res.status()} ${await res.text()}`);
  const body: unknown = await res.json();
  if (!isRecord(body)) throw new Error(`${what} returned a non-object: ${JSON.stringify(body).slice(0, 200)}`);
  return body;
}

/**
 * The learner's current LessonState. Uses the lesson start endpoint, which returns the saved state
 * without adding a turn once the lesson has begun; call it after the page has started the lesson.
 */
export async function fetchLessonState(request: APIRequestContext, sessionId: string): Promise<LessonState> {
  const url = signedInBffUrl(`/api/lesson/${encodeURIComponent(sessionId)}/start`);
  const body = await readJson(await request.post(url), `Lesson state for ${sessionId}`);
  if (!isRecord(body.lesson) || !isRecord(body.progress) || !isArray(body.turns)) {
    throw new Error(`Lesson state for ${sessionId} is missing lesson/progress/turns.`);
  }
  return body as unknown as LessonState;
}

/** The frozen items of one short test, in the order the page shows them. */
export async function fetchAttempt(request: APIRequestContext, assessmentId: string): Promise<AssessmentAttemptView> {
  const url = signedInBffUrl(`/api/assessment/${encodeURIComponent(assessmentId)}`);
  const body = await readJson(await request.get(url), `Short test ${assessmentId}`);
  if (!isArray(body.items) || body.items.length === 0) throw new Error(`Short test ${assessmentId} has no items.`);
  return body as unknown as AssessmentAttemptView;
}

/** Creates a fresh short test for a lesson the learner has unlocked; returns its id. */
export async function createAttempt(request: APIRequestContext, sessionId: string): Promise<string> {
  const res = await request.post(signedInBffUrl("/api/assessment/create"), {
    data: { session_id: sessionId, resume_existing: false },
  });
  const body = await readJson(res, `New short test for ${sessionId}`);
  return need(body, "assessment_id", isString, "create response");
}
