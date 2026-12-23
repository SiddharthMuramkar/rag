/**
 * What every lesson page promises, whatever its picture: nothing axe can fault, contrast included; plain words around
 * the lesson; targets a thumb can hit; no scrolling sideways; and stillness for people who ask for less motion.
 */
import { PLAYER } from "../src/copy/player";
import {
  STEPS,
  answerStep,
  assertNoHorizontalOverflow,
  expect,
  expectWrapUp,
  goOn,
  lessonWords,
  openLesson,
  orderedLessons,
  resetLearner,
  test,
  unlockAll,
  type E2EFixtures,
} from "./fixtures";
import { expectAxeClean } from "./helpers/axe";
import { closeAccountMenu, expectNoJargon, expectQuietHeader, openAccountMenu } from "./helpers/chrome";
import { expectEasyToTap } from "./helpers/taps";

type Page = E2EFixtures["signedInPage"];

const FIRST_OF_EACH_COURSE = orderedLessons().filter((lesson, at, all) => at === 0 || lesson.trackId !== all[at - 1].trackId);
const LOOKS = [
  { name: "phone, light", viewport: { width: 390, height: 844 }, colorScheme: "light" },
  { name: "laptop, dark", viewport: { width: 1280, height: 800 }, colorScheme: "dark" },
  { name: "small phone, dark", viewport: { width: 340, height: 740 }, colorScheme: "dark" },
  { name: "laptop, light", viewport: { width: 1280, height: 800 }, colorScheme: "light" },
] as const;

/** Everything that is moving right now, after the page has had a moment to settle. */
async function moving(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === "running" && Number(a.effect?.getComputedTiming().duration ?? 0) > 1)
      .map((a) => (a instanceof CSSAnimation ? a.animationName : a.constructor.name)),
  );
}

async function check(page: Page, label: string): Promise<void> {
  await assertNoHorizontalOverflow(page, label);
  await expectNoJargon(page, label, ["beat", "turn-n"]); // everyday words in a lesson: beating the market, turning 90
  await expectEasyToTap(page, label);
  await expectAxeClean(page, label);
}

test.beforeEach(async ({ signedInPage: page }) => {
  resetLearner();
  await unlockAll(page);
  await page.emulateMedia({ reducedMotion: "reduce" }); // so nothing is measured halfway through a movement
});

for (const [at, lesson] of FIRST_OF_EACH_COURSE.entries()) {
  const look = LOOKS[at % LOOKS.length];
  test(`course ${lesson.trackNumber} opens with a lesson anyone can use (${look.name})`, async ({ signedInPage: page }) => {
    await page.setViewportSize(look.viewport);
    await page.emulateMedia({ colorScheme: look.colorScheme, reducedMotion: "reduce" });
    await openLesson(page, lesson.sessionId);
    await expect(page.locator("html")).toHaveAttribute("data-theme", look.colorScheme);
    await expectQuietHeader(page, { signedIn: true, label: lesson.sessionId });
    for (const step of STEPS) {
      const label = `${lesson.sessionId} step ${step} (${look.name})`;
      await check(page, label);
      await answerStep(page, lesson.sessionId, step, "wrong");
      await answerStep(page, lesson.sessionId, step);
      await check(page, `${label}, answered`);
      await goOn(page);
    }
    await expectWrapUp(page);
    await check(page, `${lesson.sessionId} summed up (${look.name})`);
  });
}

test("a talk with the tutor and the Account menu keep the same promises", async ({ signedInPage: page }) => {
  await page.setViewportSize(LOOKS[0].viewport);
  await openLesson(page, FIRST_OF_EACH_COURSE[0].sessionId);
  await page.getByRole("button", { name: PLAYER.simpler, exact: true }).click();
  await expect(page.getByRole("region", { name: "Conversation with the tutor" })).toBeVisible();
  await check(page, "a talk with the tutor");
  await openAccountMenu(page);
  await expectNoJargon(page, "a lesson with the Account menu open");
  await closeAccountMenu(page);
});

test("nothing moves by itself for people who ask for less motion", async ({ signedInPage: page }) => {
  const [first] = FIRST_OF_EACH_COURSE;
  await openLesson(page, first.sessionId);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");
  for (const step of STEPS) {
    await answerStep(page, first.sessionId, step);
    expect(await moving(page), `step ${step}`).toEqual([]);
    await goOn(page);
  }
  await expect(lessonWords(page)).toBeVisible();
  expect(await moving(page), "the last page").toEqual([]);
});
