/**
 * A lesson on a phone, where the picture sits between the title and the words. The page is sent picture first, so on a
 * slow connection the picture has to wait for the title above it. Otherwise everything jumps down when the title comes in.
 */
import { PLAYER } from "../src/copy/player";
import { expect, firstLessonIds, lessonPath, resetLearner, test, URLS, VIEWPORTS } from "./fixtures";

const [LESSON] = firstLessonIds(1);
const PICTURE = ".pl-picture";

test.beforeEach(() => void resetLearner());

test("keeps the picture back until the title above it has arrived", async ({ browser }) => {
  // Without scripts, a page that was cut off stays exactly as far as it got.
  const context = await browser.newContext({ baseURL: URLS.signedIn, viewport: VIEWPORTS.mobile, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    const whole = await (await page.request.get(lessonPath(LESSON))).text();
    let arrived = whole;
    await page.route(`**${lessonPath(LESSON)}`, (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: arrived }));

    for (const next of ['class="pl-lead"', 'class="pl-text"']) {
      expect(whole).toContain(next);
      arrived = whole.slice(0, whole.indexOf(next));
      await page.goto(lessonPath(LESSON));
      await expect(page.locator(PICTURE), `before ${next}`).toBeAttached();
      await expect(page.locator(PICTURE), `before ${next}`).toBeHidden();
    }

    arrived = whole;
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
  await page.getByRole("button", { name: PLAYER.next }).click();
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
