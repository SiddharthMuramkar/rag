/**
 * Liquid Glass really renders (port of aed6411 a11y-glass-and-motion glass gate): the computed
 * backdrop-filter carries blur() and saturate() and the ::before rim is drawn, in light and dark,
 * on the lesson header, composer, step popover, syllabus drawer, Account menu, concept sheet,
 * public storefront/curriculum chrome, mobile drawer, and valuation workbench.
 */
import { expect, resetLearner, test, VIEWPORTS, type E2EFixtures } from "./fixtures";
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

    await page.locator("#lesson-breadcrumb-trigger").click();
    const syllabus = page.getByRole("dialog", { name: "Course syllabus" });
    await expectGlass(syllabus, `syllabus drawer (${scheme})`);
    await page.keyboard.press("Escape");
    await expect(syllabus).toHaveCount(0);

    const menu = await openAccountMenu(page);
    await expectGlass(menu, `Account menu (${scheme})`);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();

    const [, sheet] = await openConceptSheet(page);
    await expectGlass(sheet, `concept sheet (${scheme})`);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  });

  test(`landing, curriculum and mobile nav glass surfaces render glass (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await expectTheme(page, scheme);
    await expectGlass(page.locator("header.rex-glass-nav"), `landing header (${scheme})`);
    await expectGlass(
      page.locator('[aria-label="Interactive learning story preview"]'),
      `hero story showcase (${scheme})`,
    );

    await page.setViewportSize(VIEWPORTS.mobile);
    await page.getByRole("banner").getByRole("button", { name: "Open navigation menu" }).click();
    await expectGlass(
      page.getByRole("dialog", { name: "Mobile navigation" }),
      `mobile nav sheet (${scheme})`,
    );
    await page.keyboard.press("Escape");

    await page.setViewportSize(VIEWPORTS.desktop);
    await page.goto("/curriculum");
    await expectTheme(page, scheme);
    await expectGlass(page.locator("header.rex-glass-nav"), `curriculum header (${scheme})`);
    await expectGlass(
      page
        .locator(".lg-glass")
        .filter({ has: page.getByRole("searchbox", { name: "Search courses and lesson topics" }) }),
      `curriculum command bar (${scheme})`,
    );
    await expectGlass(
      page.locator("article.lg-glass-card").first(),
      `curriculum course card (${scheme})`,
    );
  });

  test(`valuation workbench glass surfaces render glass (${scheme})`, async ({ signedInPage: page }) => {
    resetLearner();
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/learn/beta");
    await expectTheme(page, scheme);
    await expectGlass(page.locator("header.lg-glass-bar"), `valuator header (${scheme})`);
    await expectGlass(
      page.getByRole("button", { name: "Full workbook model" }),
      `valuator mode button (${scheme})`,
    );
    await expectGlass(
      page.locator("main section.lg-glass-card").first(),
      `valuator step card (${scheme})`,
    );
  });
}
