/** A lesson on a phone: the title and the story first, then the widget, then the rest. */
import { PLAYER } from "../src/copy/player";
import { answerStep, expect, firstLessonIds, goOn, lessonPath, resetLearner, test, URLS, VIEWPORTS } from "./fixtures";

const [LESSON] = firstLessonIds(1);
const PICTURE = ".pl-picture";

test.beforeEach(() => void resetLearner());

test("the title and the story come before the picture, even without scripts", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: URLS.signedIn, viewport: VIEWPORTS.mobile, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(lessonPath(LESSON));
    await expect(page.locator(PICTURE)).toBeVisible();
    const top = async (part: string) => (await page.locator(part).first().boundingBox())!.y;
    expect(await top(".pl-lead")).toBeLessThan(await top(PICTURE));
  } finally {
    await context.close();
  }
});

test("never loads YouTube embeds on the lesson or wrap-up page on a phone", async ({ signedInPage: page }) => {
  const asked: string[] = [];
  await page.route(/youtube|youtu\.be/, (route) => {
    asked.push(route.request().url());
    return route.abort();
  });
  await page.setViewportSize(VIEWPORTS.mobile);
  await page.goto(`${lessonPath(LESSON)}?step=3`);
  await answerStep(page, LESSON, 3);
  await goOn(page);
  await expect(page.getByRole("heading", { name: PLAYER.wrapTitle })).toBeVisible();
  await expect(page.locator(PICTURE)).toBeHidden();
  await expect(page.locator("iframe")).toHaveCount(0);
  expect(asked).toEqual([]);
});
