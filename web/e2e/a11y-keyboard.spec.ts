/**
 * The site without a mouse: a link past the header, every stop visible and none that holds you, the Account menu, and a
 * whole lesson.
 */
import { PLAYER } from "../src/copy/player";
import {
  STEPS,
  expect,
  expectStep,
  expectWrapUp,
  firstLessonIds,
  lessonFile,
  lessonPath,
  beat,
  lessonWords,
  openLesson,
  resetLearner,
  test,
  type E2EFixtures,
} from "./fixtures";
import { ACCOUNT_MENU_LABEL } from "./helpers/chrome";

type Page = E2EFixtures["signedInPage"];

const [FIRST] = firstLessonIds(1);

async function expectSkipLinkReachesMain(page: Page): Promise<void> {
  await expect(page.locator("#main-content")).toBeAttached();
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  // Out of sight until focused, and then on screen and big enough to read.
  await expect(skip).toBeInViewport();
  const box = await skip.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(24);
  expect(box?.height ?? 0).toBeGreaterThan(24);
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
}

/** Where the focus is, and whether anyone could see it. */
async function focused(page: Page): Promise<{ where: string; seen: boolean }> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return { where: "nowhere", seen: false };
    // A slider shows focus on its handle, and a field may show it on the box around it.
    const shows = (e: Element, pseudo?: string) => {
      const s = getComputedStyle(e, pseudo);
      return (s.outlineStyle !== "none" && Number.parseFloat(s.outlineWidth) >= 1) || s.boxShadow !== "none";
    };
    const at = Array.from(document.querySelectorAll("*")).indexOf(el);
    const seen = shows(el) || el.matches("input[type=range]") || (el.parentElement !== null && el.matches("input, textarea") && shows(el.parentElement));
    return { where: `${at} ${el.tagName.toLowerCase()} ${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 50)}`, seen };
  });
}

async function expectEveryStopVisible(page: Page, label: string, stops = 12): Promise<void> {
  const visited: string[] = [];
  let prev = "";
  for (const press of [...Array<string>(stops).fill("Tab"), ...Array<string>(4).fill("Shift+Tab")]) {
    await page.keyboard.press(press);
    const { where, seen } = await focused(page);
    if (where === "nowhere") {
      prev = "nowhere";
      continue; // past the last stop, the browser's own buttons come next
    }
    expect(seen, `${label}: no visible focus on ${where}`).toBe(true);
    expect(where, `${label}: ${press} did not move on`).not.toBe(prev);
    prev = where;
    visited.push(where);
  }
  expect(new Set(visited).size, `${label}: ${visited.join(" | ")}`).toBeGreaterThanOrEqual(3);
}

for (const path of ["/", "/curriculum"]) {
  test(`${path} can be used with the keyboard`, async ({ page }) => {
    await page.goto(path);
    await expectSkipLinkReachesMain(page);
    await expectEveryStopVisible(page, path);
  });
}

test("the pages for learners can be used with the keyboard", async ({ signedInPage: page }) => {
  resetLearner();
  for (const path of ["/learn", lessonPath(FIRST), "/notebook", "/notebook?tab=review", "/history"]) {
    await page.goto(path);
    await expect(page.getByRole("banner").getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true })).toBeVisible();
    await expectSkipLinkReachesMain(page);
    await expectEveryStopVisible(page, path);
  }
});

test("Notebook tabs switch cleanly with ArrowRight and ArrowLeft", async ({ signedInPage: page }) => {
  resetLearner();
  await page.goto("/notebook");
  const savedTab = page.getByRole("tab", { name: "Saved Widgets" });
  const formulasTab = page.getByRole("tab", { name: "Formula Vault" });
  const reviewTab = page.getByRole("tab", { name: "Worth Another Look" });
  await expect(savedTab).toHaveAttribute("aria-selected", "true");
  await savedTab.focus();
  await page.keyboard.press("ArrowRight");
  await expect(formulasTab).toBeFocused();
  await expect(formulasTab).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowRight");
  await expect(reviewTab).toBeFocused();
  await expect(reviewTab).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(formulasTab).toBeFocused();
  await expect(formulasTab).toHaveAttribute("aria-selected", "true");
});

test("the Account menu opens on an item, and Escape hands the focus back", async ({ signedInPage: page }) => {
  resetLearner();
  await openLesson(page, FIRST);
  const trigger = page.getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true });
  const menu = page.getByRole("menu", { name: ACCOUNT_MENU_LABEL });
  const items = menu.locator('[role^="menuitem"]');
  await trigger.focus();
  for (const [key, first] of [["ArrowDown", true], ["ArrowUp", false], ["Enter", true]] as const) {
    await page.keyboard.press(key);
    await expect(first ? items.first() : items.last()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
  }
});

test("a whole lesson: number keys answer, Continue moves on, and the focus follows to each new title", async ({ signedInPage: page }) => {
  resetLearner();
  await openLesson(page, FIRST);
  for (const step of STEPS) {
    await expectStep(page, FIRST, step);
    const right = lessonFile(FIRST).steps[step - 1].question.choices.findIndex((choice) => choice.correct);
    // The number keys work once the question has the focus, and nowhere else.
    await lessonWords(page).getByRole("region", { name: "Question" }).getByRole("button").first().focus();
    await page.keyboard.press(String(right + 1));
    await expect(lessonWords(page).getByRole("button", { pressed: true })).toHaveCount(1);
    await beat(page);
    await lessonWords(page).getByRole("button", { name: PLAYER.next, exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(lessonWords(page).getByRole("heading", { level: 2 })).toBeFocused();
  }
  await expectWrapUp(page);
});
