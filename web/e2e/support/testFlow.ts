/**
 * Drives a short test through the real UI: answers every question right or wrong from the
 * authored answer keys, waiting for each save, then finishes the test.
 */
import { expect, type APIRequestContext, type Page, type Response } from "@playwright/test";

import { SHORT_TEST } from "@/copy/shortTest";
import type { AssessmentItemView } from "@/generated/api";

import { beat } from "./lessonFlow";
import { fetchAttempt, itemAnswerKey, type AnswerMode } from "./answers";

/** The assessment id in a /test/{id} URL. */
export function assessmentIdFromUrl(url: string): string {
  const match = /^\/test\/([^/?#]+)$/.exec(new URL(url).pathname);
  if (!match) throw new Error(`Not a short-test URL: ${url}`);
  return decodeURIComponent(match[1]);
}

/** Matches the save of one question's answer. */
function isSave(assessmentId: string, itemId: string) {
  const savePath = `/api/bff/api/assessment/${encodeURIComponent(assessmentId)}/save`;
  return (res: Response): boolean => {
    if (res.request().method() !== "POST" || new URL(res.url()).pathname !== savePath) return false;
    const body = res.request().postDataJSON() as { item_id?: unknown } | null;
    return body?.item_id === itemId;
  };
}

/** Taps an answer to the question on screen and waits until it's saved. */
export async function pickAnswer(page: Page, assessmentId: string, item: AssessmentItemView, label: string): Promise<void> {
  const question = page.getByRole("region", { name: item.prompt, exact: true });
  const answer = question.getByRole("button", { name: label, exact: true });
  const save = page.waitForResponse(isSave(assessmentId, item.item_id));
  await answer.click();
  await expect(answer).toHaveAttribute("aria-pressed", "true");
  const res = await save;
  expect(res.ok(), `save for ${item.item_id}: HTTP ${res.status()}`).toBe(true);
}

/** Presses the last button of an open test and waits for the result. */
export async function handIn(page: Page, assessmentId: string): Promise<void> {
  const submit = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      new URL(res.url()).pathname === `/api/bff/api/assessment/${encodeURIComponent(assessmentId)}/submit`,
  );
  await page.getByRole("button", { name: SHORT_TEST.finish, exact: true }).click();
  const res = await submit;
  expect(res.ok(), `submit ${assessmentId}: HTTP ${res.status()}`).toBe(true);
  await expect(page.getByTestId("test-result").filter({ visible: true })).toBeVisible();
}

/**
 * Answers every question of the open test (in page order), then finishes it and waits for the
 * result. Returns the number of questions answered. `mode` may differ per question.
 */
export async function completeTest(
  page: Page,
  request: APIRequestContext,
  assessmentId: string,
  mode: AnswerMode | ((index: number) => AnswerMode),
): Promise<number> {
  const { items } = await fetchAttempt(request, assessmentId);
  for (const [index, item] of items.entries()) {
    const want = typeof mode === "string" ? mode : mode(index);
    const key = itemAnswerKey(item.item_id);
    await expect(page.getByText(SHORT_TEST.question(index + 1, items.length), { exact: true }).filter({ visible: true })).toBeVisible();
    await pickAnswer(page, assessmentId, item, want === "correct" ? key.correctLabel : key.wrongLabel);
    await beat(page);
    if (index < items.length - 1) await page.getByRole("button", { name: SHORT_TEST.next, exact: true }).click();
  }
  await handIn(page, assessmentId);
  return items.length;
}
