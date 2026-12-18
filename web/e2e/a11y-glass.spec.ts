/**
 * Liquid Glass really renders (port of aed6411 a11y-glass-and-motion glass gate): the computed
 * backdrop-filter carries blur() and saturate() and the ::before rim is drawn, in light and dark,
 * on the header, composer, step popover, Account menu, concept sheet and the landing showcase.
 */
import { expect, resetLearner, test, type E2EFixtures } from "./fixtures";
import {
  expectGlass,
  firstTwoLessons,
  openAccountMenu,
  openConceptSheet,
  openLesson,
  openStepPopover,
  stepPill,
} from "./helpers/lesson";

type Page = E2EFixtures["signedInPage"];

const [FIRST] = firstTwoLessons();
const SCHEMES = ["light", "dark"] as const;

async function expectTheme(page: Page, scheme: (typeof SCHEMES)[number]): Promise<void> {
  await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
}

for (const scheme of SCHEMES) {
  test(`lesson glass surfaces blur and saturate the backdrop (${scheme})`, async ({
    signedInPage: page,
  }) => {
    resetLearner();
    await page.emulateMedia({ colorScheme: scheme });
    await openLesson(page, FIRST.sessionId);
    await expectTheme(page, scheme);

    await expectGlass(page.locator("header.lg-glass-bar"), `header (${scheme})`);
    await expectGlass(page.getByRole("form", { name: "Ask a question" }), `composer (${scheme})`);
    await expectGlass(stepPill(page), `step pill (${scheme})`);

    const popover = await openStepPopover(page);
    await expectGlass(popover, `step popover (${scheme})`);
    await page.keyboard.press("Escape");
    await expect(popover).toBeHidden();

    const menu = await openAccountMenu(page);
    await expectGlass(menu, `Account menu (${scheme})`);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();

    const [, sheet] = await openConceptSheet(page);
    await expectGlass(sheet, `concept sheet (${scheme})`);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  });

  test(`landing header and hero showcase render glass (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await expectTheme(page, scheme);
    await expectGlass(page.locator("header.lg-glass-bar"), `landing header (${scheme})`);
    await expectGlass(page.getByTestId("hero-showcase"), `hero showcase (${scheme})`);
    await expectGlass(
      page.getByTestId("hero-showcase").locator("[data-playback-control]"),
      `hero playback button (${scheme})`,
    );
  });
}
