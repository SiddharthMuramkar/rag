/** The right answers to a short test, from the lesson's own file. For e2e specs only, never for app code. */
import type { APIRequestContext, APIResponse } from "@playwright/test";

import type { AssessmentAttemptView } from "@/generated/api";

import { ownQuestions } from "./content";
import { requireEnv } from "./env";

export type AnswerMode = "correct" | "wrong";

/** What to tap for one question of a lesson's own test. */
export interface ItemAnswerKey {
  itemId: string;
  correctLabel: string;
  wrongLabel: string;
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isString = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const isArray = (value: unknown): value is unknown[] => Array.isArray(value);

function need<T>(record: JsonRecord, key: string, guard: (value: unknown) => value is T, where: string): T {
  const value = record[key];
  if (!guard(value)) throw new Error(`Unexpected item shape: ${where}.${key} = ${JSON.stringify(value)}`);
  return value;
}

/** The authored key to one question, from the lesson's own file. */
export function itemAnswerKey(itemId: string): ItemAnswerKey {
  const [, slug, number] = /^item\.(.+)_t(\d+)$/.exec(itemId) ?? [];
  const choices = slug ? ownQuestions(slug)[Number(number) - 1]?.choices : undefined;
  const right = choices?.find((choice) => choice.correct);
  const wrong = choices?.find((choice) => !choice.correct);
  if (!right || !wrong) throw new Error(`No question ${itemId} in content/lessons.`);
  return { itemId, correctLabel: right.text, wrongLabel: wrong.text };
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
