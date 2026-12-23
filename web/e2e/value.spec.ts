/**
 * Valuing a business (/value) and its full version (/value/full), in a real browser: the four steps with the clinic, a
 * business of their own one question at a time, the numbers kept on this device and nowhere else, the keyboard, and
 * everything big enough to tap.
 */
import { QUESTIONS_COPY as Q, SUMS, VALUE } from "../src/copy/value";
import { COMPANY_QUESTIONS, TEN_YEARS, WORKBOOK as W } from "../src/copy/workbook";
import { assertNoHorizontalOverflow, expect, resetLearner, test, type E2EFixtures } from "./fixtures";
import { expectAxeClean } from "./helpers/axe";
import { waitForHeaderAuth } from "./helpers/chrome";
import { fontsSettled } from "./helpers/layout";
import { expectEasyToTap } from "./helpers/taps";

type Page = E2EFixtures["signedInPage"];

const PHONE = { width: 390, height: 844 };
const SMALL_PHONE = { width: 340, height: 700 };

const said = (page: Page) => page.locator("figcaption").first();
const line = (page: Page, short: string) => page.getByRole("button", { name: new RegExp(`^${short} `) });
const step = (page: Page, n: number) => page.getByRole("heading", { level: 2, name: VALUE.titles[n - 1] });
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

/** Numbers belong to whoever is signed in, so wait until the page knows who that is. */
async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await waitForHeaderAuth(page, true);
}

/** Moves on with Tab until the cursor is in a box, the way someone without a mouse would. */
async function tabToBox(page: Page): Promise<void> {
  for (let n = 0; n < 4; n += 1) {
    await page.keyboard.press("Tab");
    if (await page.evaluate(() => document.activeElement?.matches("input[type='text']"))) return;
  }
  throw new Error("There's no box to type in within four tabs");
}

/** Everything somebody typed must stay on their device. */
function watchForTyped(page: Page): string[] {
  const sent: string[] = [];
  page.on("request", (req) => { if (/8[01],?234|guided-valuation|fcff/.test(`${req.url()} ${req.postData() ?? ""}`)) sent.push(req.url()); });
  return sent;
}

test.beforeEach(() => resetLearner());

test("the old address leads here for good", async ({ signedInPage: page }) => {
  await page.goto("/learn/beta");
  await expect(page).toHaveURL(/\/value$/);
  await expect(page.getByRole("heading", { level: 1, name: VALUE.title })).toBeVisible();
});

test("the clinic goes from cash to a range in four steps, and Back goes back a step", async ({ signedInPage: page }) => {
  await open(page, "/value");
  await expect(said(page)).toHaveText("Out of $600,000 in sales, $90,000 is left at the end of the year.");
  await line(page, Q.costs.short).click();
  await page.getByRole("textbox", { name: Q.costs.ask }).fill("400,000");
  await expect(said(page), "the picture catches up once the typing stops").toContainText("$111,000 is left");
  await press(page, VALUE.done);
  await press(page, VALUE.putBack);
  await expect(said(page)).toContainText("$90,000 is left");

  for (const n of [2, 3, 4]) {
    await press(page, VALUE.onward);
    await expect(step(page, n)).toBeFocused();
  }
  await expect(said(page)).toContainText("Somewhere between $950,000 and $1.3 million");
  await page.getByText(SUMS.title).click();
  await expect(page.getByRole("row", { name: /^Left for its owners \$1,08\d,\d{3}$/ })).toBeVisible();

  await page.goBack();
  await expect(step(page, 3)).toBeVisible();
  await page.reload();
  await expect(step(page, 3)).toBeVisible();
});

test("their own business is asked one question at a time with the keyboard alone, and is still there after a reload", async ({ signedInPage: page }) => {
  const sent = watchForTyped(page);
  await open(page, "/value");
  await page.getByRole("radio", { name: VALUE.clinic }).focus();
  await page.keyboard.press("ArrowRight");
  const country = page.getByRole("combobox", { name: Q.place.ask });
  await country.focus();
  await page.keyboard.type("Ken");
  await expect(country).toHaveValue("Kenya");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("textbox", { name: Q.sales.ask })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: VALUE.needsSales })).toBeVisible();
  for (const typed of ["81234", "50000", "2000", "25", "3000", "0"]) {
    await page.keyboard.type(typed);
    await page.keyboard.press("Enter");
  }
  await expect(page.getByRole("button", { name: VALUE.onward })).toBeFocused();
  await expect(said(page)).toContainText(/Out of KES\s81,234 in sales/);
  for (const [n, answers] of [[2, ["6", "33"]], [3, ["9000", "15", "1.2"]], [4, ["5", "0"]]] as const) {
    await page.keyboard.press("Enter");
    // A new step starts at its title.
    await expect(step(page, n)).toBeFocused();
    await tabToBox(page);
    for (const typed of answers) {
      await page.keyboard.type(typed);
      await page.keyboard.press("Enter");
    }
  }
  await expect(said(page)).toContainText("Somewhere between");
  const range = await said(page).innerText();

  await page.reload();
  await waitForHeaderAuth(page, true);
  await expect(said(page)).toHaveText(range);
  const download = page.waitForEvent("download");
  await press(page, VALUE.save);
  expect((await download).suggestedFilename()).toBe(VALUE.fileName);
  expect(sent, "what they typed never leaves the device").toEqual([]);
});

test("on a phone there's one question on the screen, and the picture comes once it's answered", async ({ signedInPage: page }) => {
  await page.setViewportSize(PHONE);
  await open(page, "/value?own=1");
  await page.getByRole("combobox", { name: Q.place.ask }).selectOption("India");
  await press(page, VALUE.next);
  const picture = page.locator(".value-picture");
  await expect(picture).toBeHidden();
  await expect(page.locator("form.ask")).toHaveCount(1);
  for (const typed of ["80000", "52000", "2000", "25", "3000", "0"]) {
    await page.getByRole("textbox").fill(typed);
    await press(page, VALUE.next);
  }
  await expect(picture).toBeInViewport({ ratio: 0.9 });
  await expect(page.getByRole("button", { name: VALUE.onward })).toBeInViewport();
});

test("the full version changes with a guess, keeps it, and saves a spreadsheet", async ({ signedInPage: page }) => {
  await open(page, "/value/full");
  await page.getByLabel(W.start, { exact: true }).selectOption("consumer-staples");
  await expect(said(page)).toContainText("Today it sells for $92");
  const before = await said(page).innerText();
  await line(page, COMPANY_QUESTIONS.marginLater.short).click();
  await page.getByRole("textbox", { name: COMPANY_QUESTIONS.marginLater.ask }).fill("25");
  await page.keyboard.press("Enter");
  await expect(line(page, COMPANY_QUESTIONS.marginLater.short)).toBeFocused();
  await expect(said(page)).not.toHaveText(before);
  const after = await said(page).innerText();

  await page.reload();
  await expect(said(page)).toHaveText(after);
  await page.getByText(TEN_YEARS.title).click();
  await expect(page.getByRole("table", { name: TEN_YEARS.caption }).getByRole("row")).toHaveCount(12);
  const download = page.waitForEvent("download");
  await press(page, W.save);
  expect((await download).suggestedFilename()).toBe("harbor-household.csv");
});

for (const scheme of ["light", "dark"] as const) {
  test(`every step fits a small phone, passes axe and is big enough to tap (${scheme})`, async ({ signedInPage: page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.setViewportSize(SMALL_PHONE);
    for (const path of ["/value", "/value?step=2", "/value?step=3", "/value?step=4", "/value?own=1", "/value/full"]) {
      await open(page, path);
      await fontsSettled(page);
      for (const fold of await page.locator("main summary").all()) if (!(await fold.evaluate((el) => (el.parentElement as HTMLDetailsElement).open))) await fold.click();
      const first = page.locator("main .line").first();
      if (await first.count()) await first.click();
      await assertNoHorizontalOverflow(page, `${path} (${scheme})`);
      await expectAxeClean(page, `${path} (${scheme})`);
      await expectEasyToTap(page, `${path} (${scheme})`);
    }
  });
}
