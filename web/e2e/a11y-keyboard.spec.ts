/**
 * Keyboard accessibility (port of aed6411 a11y-glass-and-motion keyboard gates): the skip link,
 * focus restore for the Account menu, the step popover and the concept sheet, and the sheet's
 * focus trap.
 */
import { expect, resetLearner, test, type E2EFixtures } from "./fixtures";
import {
  firstTwoLessons,
  openConceptSheet,
  openLesson,
  openStepPopover,
  passStepAndContinue,
  stepPill,
} from "./helpers/lesson";

type Page = E2EFixtures["signedInPage"];

const [FIRST] = firstTwoLessons();

async function expectSkipLinkReachesMain(page: Page): Promise<void> {
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toHaveAttribute("href", "#main-content");
  // Visually hidden until focused: once focused it must be on screen and readable.
  await expect(skip).toBeInViewport();
  const box = await skip.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(24);
  expect(box?.height ?? 0).toBeGreaterThan(16);
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
}

async function activeElementInside(page: Page, testId: string): Promise<boolean> {
  return page.evaluate((id) => {
    const root = document.querySelector(`[data-testid="${id}"]`);
    return Boolean(root && document.activeElement && root.contains(document.activeElement));
  }, testId);
}

test.describe("skip link", () => {
  test("first Tab on / reaches Skip to content, Enter moves focus to the main region", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator("#main-content")).toBeAttached();
    await expectSkipLinkReachesMain(page);
  });

  test("the same skip link works on a lesson", async ({ signedInPage }) => {
    resetLearner();
    await openLesson(signedInPage, FIRST.sessionId);
    await expectSkipLinkReachesMain(signedInPage);
  });
});

test.describe("focus restore and traps in the lesson", () => {
  test.beforeEach(() => {
    resetLearner();
  });

  test("Account menu: arrows open it on an item, Escape returns focus to the trigger", async ({
    signedInPage: page,
  }) => {
    await openLesson(page, FIRST.sessionId);
    const trigger = page.getByRole("button", { name: "Account", exact: true });
    const menu = page.getByRole("menu", { name: "Account" });

    await trigger.focus();
    await page.keyboard.press("ArrowDown");
    await expect(menu).toBeVisible();
    const items = menu.locator('[role^="menuitem"]');
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();

    await page.keyboard.press("ArrowUp");
    await expect(menu).toBeVisible();
    await expect(items.last()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(menu).toBeVisible();
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  });

  test("step popover: focus starts on the current step, arrows skip future steps, Escape restores", async ({
    signedInPage: page,
  }) => {
    await openLesson(page, FIRST.sessionId);
    await passStepAndContinue(page, FIRST.sessionId, 0);
    await stepPill(page).focus();
    await page.keyboard.press("Enter");
    const popover = page.getByTestId("step-popover");
    await expect(popover).toBeVisible();
    const current = popover.locator('button[aria-current="step"]');
    await expect(current).toBeFocused();

    // Only enabled steps take focus: ArrowDown from the last reachable step wraps to the first.
    await page.keyboard.press("ArrowDown");
    await expect(popover.locator("button[data-step-status]").first()).toBeFocused();
    await page.keyboard.press("End");
    await expect(current).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(popover).toBeHidden();
    await expect(stepPill(page)).toBeFocused();

    await openStepPopover(page);
    await page.mouse.click(5, 300);
    await expect(popover).toBeHidden();
  });

  test("concept sheet: focus lands on Close, Tab and Shift+Tab stay inside, Escape restores the chip", async ({
    signedInPage: page,
  }) => {
    await openLesson(page, FIRST.sessionId);
    const [chip, sheet] = await openConceptSheet(page);
    const close = sheet.getByRole("button", { name: "Close" });
    await expect(close).toBeFocused();
    await expect(page.getByTestId("concept-mastery")).toBeVisible();

    const focusables = await sheet
      .locator('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')
      .count();
    for (let i = 0; i < focusables + 2; i += 1) {
      await page.keyboard.press("Tab");
      expect(await activeElementInside(page, "concept-sheet"), `Tab ${i + 1} left the sheet`).toBe(true);
    }
    await close.focus();
    await page.keyboard.press("Shift+Tab");
    expect(await activeElementInside(page, "concept-sheet"), "Shift+Tab left the sheet").toBe(true);
    await expect(close).not.toBeFocused();
    if (focusables > 1) {
      await page.keyboard.press("Tab");
      await expect(close).toBeFocused();
    }

    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(chip).toBeFocused();

    // Close button path restores focus the same way.
    await chip.press("Enter");
    await expect(sheet).toBeVisible();
    await expect(close).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(sheet).toBeHidden();
    await expect(chip).toBeFocused();
  });
});

test.describe("keyboard accessibility on public storefront and catalog", () => {
  test("mobile public nav drawer opens via keyboard and Escape restores focus to trigger", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const menuBtn = page.getByRole("banner").getByRole("button", { name: "Open navigation menu" });
    await menuBtn.focus();
    await page.keyboard.press("Enter");
    const nav = page.getByRole("navigation", { name: "Navigation menu" });
    await expect(nav).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(nav).toHaveCount(0);
    await expect(menuBtn).toBeFocused();
  });

  test("skip link works on /lessons and Class 1 collapse keeps focus valid", async ({ page }) => {
    await page.goto("/lessons");
    await expectSkipLinkReachesMain(page);
    const toggle = page.locator("#class-1 button[aria-expanded]").first();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toBeFocused();
  });
});
