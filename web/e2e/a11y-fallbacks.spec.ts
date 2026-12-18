/**
 * Solid fallbacks for Liquid Glass (port of aed6411 a11y-glass-and-motion fallback gates).
 * prefers-reduced-transparency: reduce (emulated over CDP) and prefers-contrast: more must turn
 * every glass surface into an opaque panel with no backdrop blur and no rim, in light and dark;
 * prefers-contrast: more also draws a solid border.
 */
import { expect, resetLearner, test, type E2EFixtures } from "./fixtures";
import {
  emulateMediaFeatures,
  expectMediaMatches,
  expectSolidFallback,
  firstTwoLessons,
  openAccountMenu,
  openConceptSheet,
  openLesson,
  openStepPopover,
  stepPill,
  type MediaFeature,
} from "./helpers/lesson";

type Page = E2EFixtures["signedInPage"];

const [FIRST] = firstTwoLessons();
const SCHEMES = ["light", "dark"] as const;

interface Mode {
  label: string;
  feature: MediaFeature;
  border: boolean;
}

const MODES: Mode[] = [
  {
    label: "prefers-reduced-transparency: reduce",
    feature: { name: "prefers-reduced-transparency", value: "reduce" },
    border: false,
  },
  {
    label: "prefers-contrast: more",
    feature: { name: "prefers-contrast", value: "more" },
    border: true,
  },
];

async function emulate(page: Page, scheme: string, mode: Mode): Promise<MediaFeature[]> {
  const features: MediaFeature[] = [{ name: "prefers-color-scheme", value: scheme }, mode.feature];
  await emulateMediaFeatures(page, features);
  return features;
}

for (const mode of MODES) {
  for (const scheme of SCHEMES) {
    test(`${mode.label}: lesson glass turns solid (${scheme})`, async ({ signedInPage: page }) => {
      resetLearner();
      const features = await emulate(page, scheme, mode);
      await openLesson(page, FIRST.sessionId);
      await expectMediaMatches(page, features);
      await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
      const opts = { border: mode.border };
      const tag = `${mode.label}, ${scheme}`;

      await expectSolidFallback(page.locator("header.lg-glass-bar"), `header (${tag})`, opts);
      await expectSolidFallback(
        page.getByRole("form", { name: "Ask a question" }),
        `composer (${tag})`,
        opts,
      );
      await expectSolidFallback(stepPill(page), `step pill (${tag})`, opts);
      await expectSolidFallback(
        page.getByTestId("still-confused-btn"),
        `still confused button (${tag})`,
        opts,
      );

      const popover = await openStepPopover(page);
      await expectSolidFallback(popover, `step popover (${tag})`, opts);
      await page.keyboard.press("Escape");
      await expect(popover).toBeHidden();

      await page.locator("#lesson-breadcrumb-trigger").click();
      const syllabus = page.getByRole("dialog", { name: "Course syllabus" });
      await expectSolidFallback(syllabus, `syllabus drawer (${tag})`, opts);
      await page.keyboard.press("Escape");
      await expect(syllabus).toHaveCount(0);

      const menu = await openAccountMenu(page);
      await expectSolidFallback(menu, `Account menu (${tag})`, opts);
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();

      const [, sheet] = await openConceptSheet(page);
      await expectSolidFallback(sheet, `concept sheet (${tag})`, opts);
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
    });

    test(`${mode.label}: public storefront and curriculum glass turn solid (${scheme})`, async ({ page }) => {
      const features = await emulate(page, scheme, mode);
      await page.goto("/");
      await expectMediaMatches(page, features);
      await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
      const opts = { border: mode.border };
      const tag = `${mode.label}, ${scheme}`;

      await expectSolidFallback(page.locator("header.rex-glass-nav"), `landing header (${tag})`, opts);
      await expectSolidFallback(
        page.locator('[aria-label="Interactive learning story preview"]'),
        `hero story showcase (${tag})`,
        opts,
      );

      await page.goto("/curriculum");
      await expectMediaMatches(page, features);
      await expectSolidFallback(page.locator("header.rex-glass-nav"), `curriculum header (${tag})`, opts);
      await expectSolidFallback(
        page
          .locator(".lg-glass")
          .filter({ has: page.getByRole("searchbox", { name: "Search courses and lesson topics" }) }),
        `curriculum command bar (${tag})`,
        opts,
      );
      await expectSolidFallback(
        page.locator("article.lg-glass-card").first(),
        `curriculum first course card (${tag})`,
        opts,
      );
    });

    test(`${mode.label}: valuation workbench glass turns solid (${scheme})`, async ({ signedInPage: page }) => {
      resetLearner();
      const features = await emulate(page, scheme, mode);
      await page.goto("/learn/beta");
      await expectMediaMatches(page, features);
      await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
      const opts = { border: mode.border };
      const tag = `${mode.label}, ${scheme}`;

      await expectSolidFallback(page.locator("header.lg-glass-bar"), `valuator header (${tag})`, opts);
      await expectSolidFallback(
        page.getByRole("button", { name: "Full workbook model" }),
        `valuator mode button (${tag})`,
        opts,
      );
      await expectSolidFallback(
        page.locator("main section.lg-glass-card").first(),
        `valuator step card (${tag})`,
        opts,
      );
    });
  }
}

test("without the preferences, the same surfaces stay glass (control)", async ({ page }) => {
  await page.goto("/");
  await expectMediaMatches(page, [
    { name: "prefers-reduced-transparency", value: "no-preference" },
    { name: "prefers-contrast", value: "no-preference" },
  ]);
  const header = page.locator("header.rex-glass-nav");
  await expect(header).toBeVisible();
  const filter = await header.evaluate((el) => window.getComputedStyle(el).backdropFilter);
  expect(filter).not.toBe("none");

  const showcase = page.locator('[aria-label="Interactive learning story preview"]');
  await expect(showcase).toBeVisible();
  const showcaseFilter = await showcase.evaluate((el) => window.getComputedStyle(el).backdropFilter);
  expect(showcaseFilter).not.toBe("none");
});
