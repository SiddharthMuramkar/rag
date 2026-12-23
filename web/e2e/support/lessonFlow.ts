/**
 * Goes through a lesson the way a learner does: reads the step, taps an answer, presses Continue. The words to expect
 * and the right answers come from the lesson's own file, so nothing here changes when a lesson is rewritten.
 */
import { expect, type Locator, type Page } from "@playwright/test";

import { PLAYER } from "@/copy/player";
import type { StepNumber } from "@/generated/lesson-steps";
import { HURRY_MS } from "@/lib/useUnhurried";

import type { AnswerMode } from "./answers";
import { lessonFile, lessonPath } from "./content";
import { requireEnv } from "./env";

export const STEPS: readonly StepNumber[] = [1, 2, 3];

const plain = (text: string): string => text.replaceAll("**", "");

/** The step on screen: its title, picture, words, question, talk and buttons. Next keeps pages you left, hidden. */
export function lessonWords(page: Page): Locator {
  return page.getByRole("main").filter({ visible: true });
}

/** The page takes a press only once it has been there for half a second (useUnhurried), so a test waits like a person. */
export async function beat(page: Page): Promise<void> {
  await page.waitForTimeout(HURRY_MS + 100);
}

function heading(page: Page, name: string): Locator {
  return lessonWords(page).getByRole("heading", { level: 2, name, exact: true });
}

/** Waits until this step is the one on screen. */
export async function expectStep(page: Page, sessionId: string, step: StepNumber): Promise<void> {
  await expect(heading(page, plain(lessonFile(sessionId).steps[step - 1].title))).toBeVisible();
}

/** Waits for the page that sums the lesson up. */
export async function expectWrapUp(page: Page): Promise<void> {
  await expect(heading(page, PLAYER.wrapTitle)).toBeVisible();
}

export async function openLesson(page: Page, sessionId: string, step: StepNumber = 1): Promise<void> {
  await page.goto(lessonPath(sessionId));
  await expectStep(page, sessionId, step);
}

/** Taps an answer to the question on screen and waits for its reply. */
export async function answerStep(page: Page, sessionId: string, step: StepNumber, mode: AnswerMode = "correct"): Promise<void> {
  const choices = lessonFile(sessionId).steps[step - 1].question.choices;
  const pick = choices.findIndex((choice) => choice.correct === (mode === "correct"));
  const choice = lessonWords(page).getByRole("region", { name: "Question" }).getByRole("button").nth(pick);
  await choice.click();
  await expect(choice).toHaveAttribute("aria-pressed", "true");
  await expect(choice.locator(".pl-reply")).toHaveText(plain(choices[pick].reply));
}

export async function goOn(page: Page): Promise<void> {
  await beat(page);
  await lessonWords(page).getByRole("button", { name: PLAYER.next, exact: true }).click();
}

/** Answers every step right, to the last page of the lesson, and waits until the lesson counts as finished. */
export async function finishLesson(page: Page, sessionId: string): Promise<void> {
  const saved = page.waitForResponse(
    (res) => new URL(res.url()).pathname === `/api/bff/api/classroom/${encodeURIComponent(sessionId)}/finish`,
  );
  for (const step of STEPS) {
    await expectStep(page, sessionId, step);
    await answerStep(page, sessionId, step);
    await goOn(page);
  }
  await expectWrapUp(page);
  expect((await saved).ok(), `${sessionId}: finished`).toBe(true);
}

/** Signed in only: opens every lesson for this learner. */
export async function unlockAll(page: Page): Promise<void> {
  const res = await page.request.put(`${requireEnv("PLAYWRIGHT_SIGNED_IN_URL")}/api/bff/api/curriculum/preferences`, {
    data: { unlock_all: true },
  });
  expect(res.status(), "open every lesson").toBe(200);
}
