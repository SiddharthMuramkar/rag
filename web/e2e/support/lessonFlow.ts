/**
 * Drives a lesson through the real UI: answers each step's check the way the grader accepts
 * (answer key read from the live lesson state through the BFF), then presses Continue.
 */
import { expect, type Page, type Response } from "@playwright/test";

import type { LessonState } from "@/generated/api";

import { activeCheck, fetchLessonState, passingCheckAnswer } from "./answers";

/** Matches the BFF POST the lesson page sends for one turn of `sessionId` (streaming or JSON). */
export function isLessonTurn(sessionId: string): (res: Response) => boolean {
  const turnPath = `/api/bff/api/lesson/${encodeURIComponent(sessionId)}/turn`;
  const streamPath = `${turnPath}/stream`;
  return (res) => {
    if (res.request().method() !== "POST") return false;
    const pathname = new URL(res.url()).pathname;
    return pathname === turnPath || pathname === streamPath;
  };
}

function parseSseFinalState(body: string, what: string): LessonState {
  const frames = body.replace(/\r\n/g, "\n").split("\n\n");
  for (let i = frames.length - 1; i >= 0; i -= 1) {
    const frame = frames[i];
    if (!frame.trim()) continue;
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of frame.split("\n")) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
    }
    if (eventName === "final" && dataLines.length > 0) {
      return JSON.parse(dataLines.join("\n")) as LessonState;
    }
  }
  throw new Error(`${what}: SSE stream had no final LessonState frame.`);
}

async function turnState(res: Response, what: string): Promise<LessonState> {
  expect(res.ok(), `${what}: HTTP ${res.status()}`).toBe(true);
  const contentType = res.headers()["content-type"] ?? "";
  if (contentType.includes("text/event-stream")) {
    return parseSseFinalState(await res.text(), what);
  }
  return (await res.json()) as LessonState;
}

function allStepsDone(state: LessonState): boolean {
  const done = new Set(state.progress.completed_beat_ids);
  return state.lesson.beats.every((beat) => done.has(beat.beat_id));
}

/**
 * Answers the check on screen correctly and returns the lesson state the tutor replied with.
 * Call it once the page shows the check card (the page has already started the lesson).
 */
export async function passCurrentCheck(page: Page, sessionId: string): Promise<LessonState> {
  const card = page.getByTestId("check-card").filter({ visible: true });
  await expect(card, "check card on screen").toBeVisible();
  const before = await fetchLessonState(page.request, sessionId);
  const check = activeCheck(before);
  if (!check) throw new Error(`${sessionId}: step ${before.progress.current_beat_id} has no check to answer.`);
  await expect(card.getByText(check.prompt, { exact: true }), "check card shows the graded check").toBeVisible();

  const answer = passingCheckAnswer(check);
  const turn = page.waitForResponse(isLessonTurn(sessionId));
  if ("choice" in answer) {
    await card.getByRole("button", { name: answer.choice, exact: true }).click();
  } else {
    await card.getByRole("textbox", { name: "Your answer", exact: true }).fill(answer.text);
    await card.getByRole("button", { name: "Check", exact: true }).click();
  }
  const after = await turnState(await turn, `${sessionId}: answer ${before.progress.current_beat_id}`);
  expect(after.active_remediation, "a correct answer does not open a detour").toBeNull();
  expect(after.progress.completed_beat_ids, "a correct answer completes the step").toContain(
    before.progress.current_beat_id,
  );
  return after;
}

/**
 * Passes every step of the open lesson, pressing Continue between steps.
 * Returns the final lesson state (every step done).
 */
export async function passEveryStep(page: Page, sessionId: string): Promise<LessonState> {
  let state = await passCurrentCheck(page, sessionId);
  const maxSteps = state.lesson.beats.length;
  for (let step = 1; !allStepsDone(state); step += 1) {
    if (step >= maxSteps) throw new Error(`${sessionId}: steps left after ${maxSteps} answers.`);
    const next = page.getByTestId("continue-button").filter({ visible: true });
    await expect(next, "Continue after a passed step").toBeEnabled();
    const turn = page.waitForResponse(isLessonTurn(sessionId));
    await next.click();
    await turnState(await turn, `${sessionId}: continue to step ${step + 1}`);
    state = await passCurrentCheck(page, sessionId);
  }
  return state;
}
