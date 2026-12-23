/** A lesson on a phone: the title and the story first, then the picture, then the rest. */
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

test("shows a clip opened from the last page, and YouTube hears nothing before that", async ({ signedInPage: page }) => {
  const asked: string[] = [];
  await page.route(/youtube/, (route) => {
    asked.push(route.request().url());
    return route.fulfill({ contentType: "text/html", body: "<title>A clip</title>" });
  });
  await page.setViewportSize(VIEWPORTS.mobile);
  await page.goto(`${lessonPath(LESSON)}?step=3`);
  await answerStep(page, LESSON, 3);
  await goOn(page);
  await expect(page.getByRole("heading", { name: PLAYER.wrapTitle })).toBeVisible();
  await expect(page.locator(PICTURE)).toBeHidden();

  const more = page.getByRole("region", { name: PLAYER.more });
  await more.locator("summary").first().click();
  await expect(more.getByRole("button", { name: PLAYER.clip })).toBeVisible();
  expect(asked).toEqual([]);
  await more.getByRole("button", { name: PLAYER.clip }).click();
  await expect(page.locator(`${PICTURE} iframe`)).toBeInViewport();
  expect(asked).toHaveLength(1);

  await page.getByRole("button", { name: PLAYER.clipBack }).click();
  await expect(page.locator(PICTURE)).toBeHidden();
});
