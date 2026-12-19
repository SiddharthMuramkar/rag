/**
 * Target size (port of aed6411 a11y-glass-and-motion target gate, WCAG 2.5.8): every enabled,
 * visible control in the lesson chrome, its popovers, the landing page, /curriculum, /how-it-works,
 * and /learn/beta is at least 24x24 CSS px, or spaced so a 24px circle on it touches no other
 * control, on a phone and on a desktop. Inline links inside running text are exempt.
 */
import { expect, resetLearner, test, VIEWPORTS, type E2EFixtures } from "./fixtures";
import {
  firstTwoLessons,
  firstV1Lesson,
  openAccountMenu,
  openLesson,
  openStepPopover,
  passStepAndContinue,
  unlockAll,
} from "./helpers/lesson";

type Page = E2EFixtures["signedInPage"];
type Locator = ReturnType<Page["locator"]>;

const [FIRST] = firstTwoLessons();
const FIRST_V1 = firstV1Lesson();
const MIN = 24;
const CONTROLS =
  'a[href], button, input:not([type="hidden"]), textarea, select, [role="tab"], ' +
  '[role^="menuitem"], [role="slider"], [role="separator"][tabindex]';

/**
 * Lists the controls inside `scope` that fail WCAG 2.5.8 as "name WxH" strings. A control under
 * 24px still passes through the spacing exception: a 24px circle on its center touches no other
 * control.
 */
async function undersized(scope: Locator): Promise<string[]> {
  return scope.evaluate(
    (root, { selector, min }) => {
      const isTarget = (el: Element): el is HTMLElement => {
        if (!(el instanceof HTMLElement)) return false;
        if (el.matches(":disabled") || el.getAttribute("aria-disabled") === "true") return false;
        const style = window.getComputedStyle(el);
        if (style.visibility === "hidden" || el.getClientRects().length === 0) return false;
        const rect = el.getBoundingClientRect();
        // Visually hidden until focused (the skip link): not a pointer target.
        if (rect.width <= 1 && rect.height <= 1) return false;
        // WCAG 2.5.8 inline exception: a link inside a sentence.
        return !(style.display === "inline" && el.closest("p, li"));
      };
      const everyTarget = Array.from(document.querySelectorAll(selector)).filter(isTarget);
      const inScope = everyTarget.filter((el) => root === el || root.contains(el));
      const failures: string[] = [];
      for (const el of inScope) {
        const rect = el.getBoundingClientRect();
        if (rect.width >= min && rect.height >= min) continue;
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const crowded = everyTarget.some((other) => {
          if (other === el || other.contains(el) || el.contains(other)) return false;
          const box = other.getBoundingClientRect();
          const dx = Math.max(box.left - cx, 0, cx - box.right);
          const dy = Math.max(box.top - cy, 0, cy - box.bottom);
          return Math.hypot(dx, dy) < min / 2;
        });
        if (!crowded) continue;
        const name = (el.getAttribute("aria-label") ?? el.textContent ?? el.tagName).trim();
        failures.push(`${name.slice(0, 40)} ${Math.round(rect.width)}x${Math.round(rect.height)}`);
      }
      return failures;
    },
    { selector: CONTROLS, min: MIN },
  );
}

async function expectTargets(scope: Locator, label: string): Promise<void> {
  await expect(scope, label).toBeVisible();
  expect(await undersized(scope), `${label}: controls under ${MIN}px`).toEqual([]);
}

for (const [name, viewport] of [
  ["phone", VIEWPORTS.mobile],
  ["desktop", VIEWPORTS.desktop],
] as const) {
  test(`lesson controls are at least 24px on a ${name}`, async ({ signedInPage: page }) => {
    resetLearner();
    await page.setViewportSize(viewport);
    await openLesson(page, FIRST.sessionId);

    await expectTargets(page.locator("header.lg-glass-bar"), `header (${name})`);
    await expectTargets(page.getByTestId("lesson-actions"), `lesson actions (${name})`);
    await expectTargets(page.getByRole("form", { name: "Ask a question" }), `composer (${name})`);
    if (name === "desktop") {
      await expectTargets(page.getByTestId("split-handle"), "split handle (desktop)");
    }

    await passStepAndContinue(page, FIRST.sessionId, 0);
    const popover = await openStepPopover(page);
    const rows = popover.locator("button[data-step-status]");
    expect(await rows.count()).toBeGreaterThan(1);
    await expectTargets(popover, `step popover (${name})`);
    await page.keyboard.press("Escape");
    await expect(popover).toBeHidden();

    await page.locator("#lesson-breadcrumb-trigger").click();
    const syllabus = page.getByRole("dialog", { name: "Course syllabus" });
    await expectTargets(syllabus, `syllabus drawer (${name})`);
    await page.keyboard.press("Escape");
    await expect(syllabus).toHaveCount(0);

    const menu = await openAccountMenu(page);
    expect(await menu.locator('[role^="menuitem"]').count()).toBeGreaterThan(1);
    await expectTargets(menu, `Account menu (${name})`);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();

    await unlockAll(page);
    await openLesson(page, FIRST_V1.sessionId);
    await expectTargets(page.getByTestId("check-card"), `check card (${name})`);
  });

  test(`landing controls are at least 24px on a ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expectTargets(page.locator("header.rex-glass-nav"), `landing header (${name})`);
    const showcase = page.locator('[aria-label="Interactive learning story preview"]');
    await expect(showcase).toBeVisible();
    await expectTargets(showcase, `hero story showcase (${name})`);
    await expectTargets(page.locator("main#main-content"), `landing main (${name})`);
    await expectTargets(page.getByRole("contentinfo"), `landing footer (${name})`);
  });

  test(`curriculum controls are at least 24px on a ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/curriculum");
    await expectTargets(page.locator("header.rex-glass-nav"), `curriculum header (${name})`);
    await expectTargets(page.locator("main#main-content"), `curriculum main (${name})`);
    await expectTargets(page.getByRole("contentinfo"), `curriculum footer (${name})`);
  });

  test(`how-it-works controls are at least 24px on a ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/how-it-works");
    await expectTargets(page.locator("header.rex-glass-nav"), `how-it-works header (${name})`);
    await expectTargets(page.locator("main#main-content"), `how-it-works main (${name})`);
    await expectTargets(page.getByRole("contentinfo"), `how-it-works footer (${name})`);
  });

  test(`valuation workbench controls are at least 24px on a ${name}`, async ({ signedInPage: page }) => {
    resetLearner();
    await page.setViewportSize(viewport);
    await page.goto("/learn/beta");
    await expectTargets(page.locator("header.lg-glass-bar"), `valuator header (${name})`);
    await expectTargets(page.locator("main#main-content"), `valuator main (${name})`);
  });
}

test("the skip link is a real target once focused", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  const box = await skip.boundingBox();
  if (!box) throw new Error("focused skip link has no box");
  expect(box.width).toBeGreaterThanOrEqual(MIN);
  expect(box.height).toBeGreaterThanOrEqual(MIN);
});
