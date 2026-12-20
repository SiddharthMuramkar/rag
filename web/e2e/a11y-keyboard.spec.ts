/**
 * Keyboard accessibility (port of aed6411 a11y-glass-and-motion keyboard gates): the skip link,
 * focus restore for the Account menu, the syllabus drawer, the step popover, the concept sheet,
 * the mobile navigation sheet, curriculum accordions, and the valuation guide modal.
 */
import { expect, resetLearner, test, VIEWPORTS, type E2EFixtures } from "./fixtures";
import { ACCOUNT_MENU_LABEL } from "./helpers/chrome";
import {
  firstTwoLessons,
  firstV1Lesson,
  openConceptSheet,
  openLesson,
  openStepPopover,
  passStepAndContinue,
  stepPill,
  unlockAll,
} from "./helpers/lesson";

type Page = E2EFixtures["signedInPage"];

const [FIRST] = firstTwoLessons();
const FIRST_V1 = firstV1Lesson();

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

async function activeElementInsideSelector(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel);
    return Boolean(root && document.activeElement && root.contains(document.activeElement));
  }, selector);
}

test.describe("skip link", () => {
  test("first Tab on / reaches Skip to content, Enter moves focus to the main region", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator("#main-content")).toBeAttached();
    await expectSkipLinkReachesMain(page);
  });

  test("the skip link works on /how-it-works", async ({ page }) => {
    await page.goto("/how-it-works");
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
    const trigger = page.getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true });
    const menu = page.getByRole("menu", { name: ACCOUNT_MENU_LABEL });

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

  test("syllabus drawer: focus lands on Close, Tab stays inside, Escape restores breadcrumb trigger", async ({
    signedInPage: page,
  }) => {
    await openLesson(page, FIRST.sessionId);
    const trigger = page.locator("#lesson-breadcrumb-trigger");
    await trigger.focus();
    await page.keyboard.press("Enter");

    const drawer = page.getByRole("dialog", { name: "Course syllabus" });
    await expect(drawer).toBeVisible();
    const closeBtn = drawer.getByRole("button", { name: "Close syllabus" });
    await expect(closeBtn).toBeFocused();

    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press("Tab");
      expect(
        await activeElementInsideSelector(page, '[role="dialog"][aria-label="Course syllabus"]'),
        `Tab ${i + 1} left the syllabus drawer`,
      ).toBe(true);
    }

    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test("step popover: focus starts on the current step, arrows skip future steps, Escape restores", async ({
    signedInPage: page,
  }) => {
    // v2_ladder: every rung + Jump to wrap-up is reachable by keyboard arrows.
    await openLesson(page, FIRST.sessionId);
    await passStepAndContinue(page, FIRST.sessionId, 0);
    await stepPill(page).focus();
    await page.keyboard.press("Enter");
    const v2Popover = page.getByTestId("step-popover");
    await expect(v2Popover).toBeVisible();
    await expect(v2Popover.locator('button[aria-current="step"]')).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(v2Popover.locator("button[data-step-status]").nth(2)).toBeFocused();
    await page.keyboard.press("Home");
    await expect(v2Popover.locator("button[data-step-status]").first()).toBeFocused();
    await page.keyboard.press("End");
    await expect(v2Popover.getByTestId("step-popover-wrap-up")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(v2Popover).toBeHidden();
    await expect(stepPill(page)).toBeFocused();

    // v1_beats: only enabled steps take focus; ArrowDown from the last reachable step wraps to step 1.
    await unlockAll(page);
    await openLesson(page, FIRST_V1.sessionId);
    await passStepAndContinue(page, FIRST_V1.sessionId, 0);
    await stepPill(page).focus();
    await page.keyboard.press("Enter");
    const popover = page.getByTestId("step-popover");
    await expect(popover).toBeVisible();
    const current = popover.locator('button[aria-current="step"]');
    await expect(current).toBeFocused();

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
      expect(
        await activeElementInsideSelector(page, '[data-testid="concept-sheet"]'),
        `Tab ${i + 1} left the sheet`,
      ).toBe(true);
    }
    await close.focus();
    await page.keyboard.press("Shift+Tab");
    expect(
      await activeElementInsideSelector(page, '[data-testid="concept-sheet"]'),
      "Shift+Tab left the sheet",
    ).toBe(true);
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

test.describe("keyboard accessibility on public storefront, curriculum and valuator", () => {
  test("mobile public nav drawer opens via keyboard and Escape restores focus to trigger", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.mobile);
    await page.goto("/");
    const menuBtn = page.getByRole("banner").getByRole("button", { name: "Open navigation menu" });
    await menuBtn.focus();
    await page.keyboard.press("Enter");
    const sheet = page.getByRole("dialog", { name: "Mobile navigation" });
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(menuBtn).toBeFocused();
  });

  test("skip link works on /curriculum and Course 1 collapse keeps focus valid", async ({ page }) => {
    await page.goto("/curriculum");
    await expectSkipLinkReachesMain(page);
    const toggle = page.locator("article[data-course-slug]").first().locator("button[aria-expanded]").first();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toBeFocused();
  });

  test("valuation guide modal on /learn/beta opens via keyboard and closes on Escape", async ({
    signedInPage: page,
  }) => {
    resetLearner();
    await page.goto("/learn/beta");
    await page.locator('ol[aria-label="Valuation steps"]').getByRole("button", { name: "Estimate a value" }).click();
    const guideBtn = page.getByRole("button", { name: "Valuation guide" });
    await guideBtn.focus();
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("dialog", { name: "Valuation guide" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });
});
