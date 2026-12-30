/**
 * Gate 4 — Liquid Glass accessibility across every signed-out and signed-in page in both light
 * and dark themes: WCAG AA contrast via axe-core, real translucent backdrop-filter blur + saturate
 * on glass surfaces, and `prefers-reduced-transparency: reduce` fallback removing blur cleanly.
 */
import type { CDPSession } from "@playwright/test";
import {
  createAttempt,
  expect,
  firstLessonIds,
  lessonPath,
  orderedLessons,
  resetLearner,
  test,
  URLS,
  VIEWPORTS,
  type Page,
} from "./fixtures";
import { expectAxeClean } from "./helpers/axe";
import { openAccountMenu } from "./helpers/chrome";
import { expectTheme, type Theme } from "./helpers/layout";

const SIGNED_OUT_ROUTES = [
  "/",
  "/curriculum",
  "/how-it-works",
  "/login",
  "/privacy",
  "/terms",
] as const;

const SIGNED_IN_ROUTES = [
  "/learn",
  "/notebook",
  "/notebook?tab=formulas",
  "/notebook?tab=review",
  "/history",
  "/value",
  "/value/full",
] as const;

const GLASS_SELECTOR = [
  "header.lg-glass-bar",
  "header.rex-glass-nav",
  ".lg-glass-card",
  ".lg-glass-pill",
  ".lg-glass-popover",
  ".lg-glass-sheet",
  ".rex-glass-window",
].join(", ");

const [FIRST_LESSON] = firstLessonIds(1);

const cdpSessions = new WeakMap<Page, CDPSession>();

async function setEmulatedPreferences(
  page: Page,
  scheme: Theme,
  reducedTransparency: "no-preference" | "reduce",
): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  let cdp = cdpSessions.get(page);
  if (!cdp) {
    cdp = await page.context().newCDPSession(page);
    cdpSessions.set(page, cdp);
  }
  await cdp.send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-color-scheme", value: scheme },
      { name: "prefers-reduced-transparency", value: reducedTransparency },
    ],
  });
  await page.waitForTimeout(250);
}

interface GlassProbe {
  selector: string;
  backdropFilter: string;
  backgroundColor: string;
  hasSpecularRim: boolean;
}

async function probeVisibleGlass(page: Page, selector = GLASS_SELECTOR): Promise<GlassProbe[]> {
  return page.evaluate((sel) => {
    const out: GlassProbe[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (rect.width < 2 || rect.height < 2 || style.display === "none" || style.visibility === "hidden") {
        continue;
      }
      const before = getComputedStyle(el, "::before");
      const hasPseudoRim =
        before.content !== "none" &&
        before.content !== "" &&
        before.opacity !== "0";
      const hasInsetHighlight = style.boxShadow.includes("inset");
      out.push({
        selector: `${el.tagName.toLowerCase()}.${Array.from(el.classList).slice(0, 3).join(".")}`,
        backdropFilter:
          style.getPropertyValue("backdrop-filter") ||
          style.getPropertyValue("-webkit-backdrop-filter") ||
          "none",
        backgroundColor: style.backgroundColor,
        hasSpecularRim: hasPseudoRim || hasInsetHighlight,
      });
    }
    return out;
  }, selector);
}

async function assertGlassAndFallback(
  page: Page,
  label: string,
  scheme: Theme,
  options: { requireBlur?: boolean } = {},
): Promise<void> {
  await setEmulatedPreferences(page, scheme, "no-preference");
  await expectTheme(page, scheme);
  await expectAxeClean(page, `${label} (${scheme})`);

  const normalSurfaces = await probeVisibleGlass(page);
  expect(normalSurfaces.length, `${label} (${scheme}): expected visible glass surfaces`).toBeGreaterThan(0);

  if (options.requireBlur !== false) {
    const blurred = normalSurfaces.filter(
      (s) => /blur\(/i.test(s.backdropFilter) && /saturate\(/i.test(s.backdropFilter),
    );
    expect(
      blurred.length,
      `${label} (${scheme}): expected backdrop-filter blur+saturate on glass surfaces; saw ${JSON.stringify(normalSurfaces.slice(0, 5))}`,
    ).toBeGreaterThan(0);

    const rimmed = normalSurfaces.filter((s) => s.hasSpecularRim);
    expect(
      rimmed.length,
      `${label} (${scheme}): expected specular rim or inset highlight on glass surfaces`,
    ).toBeGreaterThan(0);
  }

  await setEmulatedPreferences(page, scheme, "reduce");
  const reducedMatches = await page.evaluate(
    () => window.matchMedia("(prefers-reduced-transparency: reduce)").matches,
  );
  expect(reducedMatches, `${label} (${scheme}): prefers-reduced-transparency media feature active`).toBe(true);
  const reducedSurfaces = await probeVisibleGlass(page);
  expect(reducedSurfaces.length, `${label} (${scheme}, reduced-transparency): glass surfaces present`).toBeGreaterThan(0);
  const stillBlurred = reducedSurfaces.filter((s) => /blur\(/i.test(s.backdropFilter));
  expect(
    stillBlurred,
    `${label} (${scheme}, reduced-transparency): backdrop-filter blur must be removed`,
  ).toEqual([]);
  await expectAxeClean(page, `${label} (${scheme}, reduced-transparency)`);
  await setEmulatedPreferences(page, scheme, "no-preference");
}

test.describe("Liquid Glass accessibility and reduced-transparency fallback", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`signed-out public pages pass glass a11y and reduced-transparency (${scheme})`, async ({ page }) => {
      await page.setViewportSize(VIEWPORTS.desktop);
      await setEmulatedPreferences(page, scheme, "no-preference");
      for (const route of SIGNED_OUT_ROUTES) {
        await page.goto(route);
        await expect(page.locator("h1").first()).toBeVisible();
        await assertGlassAndFallback(page, `signed-out ${route}`, scheme);
      }
    });

    test(`signed-in pages pass glass a11y and reduced-transparency (${scheme})`, async ({ signedInPage: page }) => {
      resetLearner();
      await page.setViewportSize(VIEWPORTS.desktop);
      await setEmulatedPreferences(page, scheme, "no-preference");
      for (const route of SIGNED_IN_ROUTES) {
        await page.goto(route);
        await expect(page.locator("h1").first()).toBeVisible();
        await assertGlassAndFallback(page, `signed-in ${route}`, scheme);
      }
    });

    test(`lesson room, step popover, syllabus drawer, and account menu pass glass a11y (${scheme})`, async ({
      signedInPage: page,
    }) => {
      resetLearner();
      await page.setViewportSize(VIEWPORTS.desktop);
      await setEmulatedPreferences(page, scheme, "no-preference");
      await page.goto(lessonPath(FIRST_LESSON));
      await expect(page.locator(".pl-room h2.pl-title")).toBeVisible();

      // Base lesson room: header, composer, step pill
      await assertGlassAndFallback(page, "lesson room", scheme);

      // Step popover open
      await page.getByTestId("step-pill").click();
      await expect(page.getByTestId("step-popover")).toBeVisible();
      await assertGlassAndFallback(page, "lesson step popover", scheme);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("step-popover")).toHaveCount(0);

      // Syllabus drawer open
      await page.getByTestId("lesson-breadcrumb-trigger").click();
      await expect(page.getByRole("dialog", { name: /syllabus|courses/i })).toBeVisible();
      await assertGlassAndFallback(page, "lesson syllabus drawer", scheme);
      await page.keyboard.press("Escape");

      // Account menu open
      await openAccountMenu(page);
      await assertGlassAndFallback(page, "lesson account menu", scheme);
      await page.keyboard.press("Escape");
    });

    test(`short test page passes glass a11y and reduced-transparency (${scheme})`, async ({
      signedInPage: page,
    }) => {
      resetLearner();
      const testLesson = orderedLessons().find((entry) => entry.hasTest);
      if (!testLesson) throw new Error("No lesson with short test found.");
      const unlock = await page.request.put(`${URLS.signedIn}/api/bff/api/curriculum/preferences`, {
        data: { unlock_all: true },
      });
      expect(unlock.status()).toBe(200);
      const assessmentId = await createAttempt(page.request, testLesson.sessionId);

      await page.setViewportSize(VIEWPORTS.desktop);
      await setEmulatedPreferences(page, scheme, "no-preference");
      await page.goto(`/test/${encodeURIComponent(assessmentId)}`);
      await expect(page.getByTestId("test-question")).toBeVisible();
      await assertGlassAndFallback(page, "short test", scheme);
    });
  }
});
