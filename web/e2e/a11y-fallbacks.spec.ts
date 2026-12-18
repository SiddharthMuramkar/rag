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
        page.getByRole("button", { name: "I don't get this" }),
        `I don't get this (${tag})`,
        opts,
      );

      const popover = await openStepPopover(page);
      await expectSolidFallback(popover, `step popover (${tag})`, opts);
      await page.keyboard.press("Escape");
      await expect(popover).toBeHidden();

      const menu = await openAccountMenu(page);
      await expectSolidFallback(menu, `Account menu (${tag})`, opts);
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();

      const [, sheet] = await openConceptSheet(page);
      await expectSolidFallback(sheet, `concept sheet (${tag})`, opts);
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
    });

    test(`${mode.label}: landing glass turns solid (${scheme})`, async ({ page }) => {
      const features = await emulate(page, scheme, mode);
      await page.goto("/");
      await expectMediaMatches(page, features);
      await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
      const opts = { border: mode.border };
      const tag = `${mode.label}, ${scheme}`;
      await expectSolidFallback(page.locator("header.lg-glass-bar"), `landing header (${tag})`, opts);
      await expectSolidFallback(
        page.getByRole("banner").getByRole("link", { name: "Sign in", exact: true }),
        `landing Sign in glass button (${tag})`,
        opts,
      );
      await expect(page.locator("#try-a-lesson")).toBeVisible();
    });
  }
}

test("without the preferences, the same surfaces stay glass (control)", async ({ page }) => {
  await page.goto("/");
  await expectMediaMatches(page, [
    { name: "prefers-reduced-transparency", value: "no-preference" },
    { name: "prefers-contrast", value: "no-preference" },
  ]);
  const header = page.locator("header.lg-glass-bar");
  await expect(header).toBeVisible();
  const filter = await header.evaluate((el) => window.getComputedStyle(el).backdropFilter);
  expect(filter).not.toBe("none");
  const signIn = page.getByRole("banner").getByRole("link", { name: "Sign in", exact: true });
  await expect(signIn).toBeVisible();
  const btnFilter = await signIn.evaluate((el) => window.getComputedStyle(el).backdropFilter);
  expect(btnFilter).not.toBe("none");
});
