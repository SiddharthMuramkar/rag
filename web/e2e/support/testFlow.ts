/**
 * Drives a short test through the real UI: answers every question right or wrong from the
 * authored answer keys (content/items), waiting for each draft save, then finishes the test.
 */
import { expect, type APIRequestContext, type Page, type Response } from "@playwright/test";

import type { AssessmentItemView } from "@/generated/api";

import {
  fetchAttempt,
  itemAnswerKey,
  WRONG_WRITTEN_ANSWER,
  wrongGroup,
  wrongNumber,
  type AnswerMode,
} from "./answers";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The assessment id in a /test/{id} URL. */
export function assessmentIdFromUrl(url: string): string {
  const match = /^\/test\/([^/?#]+)$/.exec(new URL(url).pathname);
  if (!match) throw new Error(`Not a short-test URL: ${url}`);
  return decodeURIComponent(match[1]);
}

/** Matches the draft save for one item whose saved answer satisfies `accept`. */
function isSave(assessmentId: string, itemId: string, accept: (answer: JsonRecord) => boolean) {
  const savePath = `/api/bff/api/assessment/${encodeURIComponent(assessmentId)}/save`;
  return (res: Response): boolean => {
    if (res.request().method() !== "POST" || new URL(res.url()).pathname !== savePath) return false;
    const body: unknown = res.request().postDataJSON();
    return isRecord(body) && body.item_id === itemId && isRecord(body.answer) && accept(body.answer);
  };
}

async function saved(pending: Promise<Response>, itemId: string): Promise<void> {
  const res = await pending;
  expect(res.ok(), `draft save for ${itemId}: HTTP ${res.status()}`).toBe(true);
}

/** Answers the question on screen, right or wrong, and waits until the draft is saved. */
export async function answerQuestion(
  page: Page,
  assessmentId: string,
  item: AssessmentItemView,
  mode: AnswerMode,
): Promise<void> {
  const question = page.getByTestId("test-question").filter({ visible: true });
  await expect(question, "question on screen").toHaveAttribute("aria-labelledby", `question-${item.item_id}`);
  const key = itemAnswerKey(item.item_id);
  const right = mode === "correct";

  switch (key.itemType) {
    case "multiple_choice": {
      const radio = question.getByRole("radio", { name: right ? key.correctLabel : key.wrongLabel, exact: true });
      // A resumed test already shows its saved choice; clicking it again saves nothing.
      if (await radio.isChecked()) return;
      const save = page.waitForResponse(isSave(assessmentId, item.item_id, () => true));
      await radio.click();
      await saved(save, item.item_id);
      await expect(radio).toBeChecked();
      return;
    }
    case "classification": {
      for (const row of item.prompt_items) {
        const expected = key.mapping[row];
        if (expected === undefined) throw new Error(`${item.item_id}: no authored group for "${row}".`);
        const group = right ? expected : wrongGroup(key.categories, expected);
        const select = question.getByRole("combobox", { name: row, exact: true });
        await expect(select).toBeEnabled();
        if ((await select.inputValue()) === group) continue;
        const save = page.waitForResponse(
          isSave(assessmentId, item.item_id, (answer) => isRecord(answer.mapping) && answer.mapping[row] === group),
        );
        await select.selectOption(group);
        await saved(save, item.item_id);
      }
      return;
    }
    case "interpretation": {
      const text = right ? key.rubricText : WRONG_WRITTEN_ANSWER;
      const box = question.getByRole("textbox", { name: "Your answer in your own words", exact: true });
      await box.fill(text);
      const save = page.waitForResponse(isSave(assessmentId, item.item_id, (answer) => answer.text === text));
      await box.blur();
      await saved(save, item.item_id);
      return;
    }
    case "numeric": {
      const value = String(right ? key.expected : wrongNumber(key));
      const valueBox = question.getByRole("textbox", { name: "Your answer", exact: true });
      const unitBox = question.getByRole("textbox", { name: "Unit", exact: true });
      await valueBox.fill(value);
      // Leaving the number field saves it once; leaving the unit field saves both.
      const first = page.waitForResponse(isSave(assessmentId, item.item_id, (answer) => answer.value === value));
      await unitBox.fill(key.unit);
      await saved(first, item.item_id);
      const both = page.waitForResponse(
        isSave(assessmentId, item.item_id, (answer) => answer.value === value && answer.unit === key.unit),
      );
      await unitBox.blur();
      await saved(both, item.item_id);
      return;
    }
    case "model_task":
      throw new Error(`${item.item_id}: model tasks are not driven by the e2e answer keys.`);
  }
}

/**
 * Answers every question of the open test (in page order), then presses "Finish test" and waits
 * for the result. Returns the number of questions answered.
 */
export async function completeTest(
  page: Page,
  request: APIRequestContext,
  assessmentId: string,
  mode: AnswerMode,
): Promise<number> {
  const { items } = await fetchAttempt(request, assessmentId);
  for (const [index, item] of items.entries()) {
    await expect(
      page.getByText(`Question ${index + 1} of ${items.length}`, { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await answerQuestion(page, assessmentId, item, mode);
    if (index < items.length - 1) await page.getByRole("button", { name: "Next", exact: true }).click();
  }
  const submit = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      new URL(res.url()).pathname === `/api/bff/api/assessment/${encodeURIComponent(assessmentId)}/submit`,
  );
  await page.getByRole("button", { name: "Finish test", exact: true }).click();
  const res = await submit;
  expect(res.ok(), `submit ${assessmentId}: HTTP ${res.status()}`).toBe(true);
  await expect(page.getByTestId("test-result").filter({ visible: true })).toBeVisible();
  return items.length;
}
