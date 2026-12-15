import {
  completeLessonWarmup,
  expect,
  LESSON_2,
  PREFERENCES_API,
  resetOfflineLearner,
  settled,
  test,
  VIEWPORTS,
} from "./fixtures";

test("a clinic prediction leads to recomputed statements and a fresh practice case", async ({ page, request }) => {
  await resetOfflineLearner(request);
  const unlocked = await request.post(PREFERENCES_API, { data: { unlock_all_mode: true } });
  expect(unlocked.ok()).toBe(true);
  await page.setViewportSize(VIEWPORTS.mobile);
  await page.goto(`/learn/accounting?lesson=${LESSON_2}`);

  await completeLessonWarmup(page);
  await page.getByRole("button", { name: /bank cash rises by \$20,000/i }).click();

  const statements = page.locator('[data-widget="FinancialStatementViewer"]:visible');
  await expect(statements.getByRole("status").filter({ hasText: /Bank cash: \$83,000/ })).toBeVisible();
  await statements.getByRole("button", { name: "Paid this month" }).click();
  await expect(statements.getByText(/Bank cash: \$103,000.*Profit: \$18,000/)).toBeVisible();
  await statements.getByRole("button", { name: /share with tutor/i }).click();
  await settled(page);
  await expect(statements.getByRole("button", { name: "Paid this month" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/A repair shop earns \$6,000 on a job/)).toBeVisible();

  const composer = page.getByRole("form", { name: "Ask a question" });
  const ask = composer.getByRole("textbox");
  const send = composer.getByRole("button", { name: "Send" });
  await ask.fill("How did you get $83,000?");
  await send.click();
  await expect(page.getByText("How the bank balance changed", { exact: true })).toBeVisible();
  await settled(page);

  await ask.fill("Does getting paid count as a second sale?");
  await send.click();
  const detour = page.getByTestId("prerequisite-detour-banner");
  await expect(detour).toBeVisible();
  await settled(page);
  await expect(page.getByText(/The clinic earned the.*when it did the work/)).toBeVisible();
  await detour.getByRole("button", { name: "Back to your question" }).click();
  await expect(detour).toBeHidden();
  await expect(statements.getByRole("button", { name: "Paid this month" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: /Profit rises \$4,000 and bank cash falls \$2,000/ }).click();
  await settled(page);
  await page.reload();
  await expect(page.getByRole("list", { name: "Concepts in this lesson" })).toContainText("Exercise complete");
  await page.getByRole("button", { name: "Resume lesson" }).click();
  await expect(statements.getByRole("button", { name: "Paid this month" })).toHaveAttribute("aria-pressed", "true");
});
