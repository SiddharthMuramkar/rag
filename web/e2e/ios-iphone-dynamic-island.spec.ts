import type { Page } from "@playwright/test";
import { IOS_DEVICE_PROFILES, type IosDeviceProfile } from "../playwright.config";
import {
  ALL_17_WIDGET_FIXTURES,
  buildWidgetTurnSseBody,
} from "./fixtures/all-17-widgets-a2ui";
import {
  assertNoOverlap,
  cta,
  expect,
  LESSON_1,
  LESSON_1_URL,
  lessonWorkspaceReady,
  resetOfflineLearner,
  seen,
  settled,
  shown,
  SIGNED_IN_URL,
  STEP_TITLES,
  test,
} from "./fixtures";

// 1x1 transparent PNG returned for SlideDeckViewer fixture image requests so zero 404s occur.
const ONE_PX_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

const MASTERY_RIGHT_ANSWERS = [
  "forecasting",
  "depreciation",
  "multi-year",
  "typically",
  "$ 50 million",
] as const;

type BridgeRecordedCall = {
  ts: number;
  envelope: {
    v: number;
    id?: string;
    method: string;
    payload: Record<string, unknown>;
  };
};

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getProfile(projectName: string): IosDeviceProfile {
  const profile = IOS_DEVICE_PROFILES[projectName];
  expect(profile, `Missing IOS_DEVICE_PROFILES entry for ${projectName}`).toBeDefined();
  return profile!;
}

/**
 * Injects hardware safe-area CSS custom properties (`--safe-top/bottom/left/right`) before
 * page load because headless WebKit always resolves `env(safe-area-inset-*)` to `0px`.
 */
async function injectSafeAreaCss(
  page: Page,
  safeArea: { top: number; bottom: number; left: number; right: number },
): Promise<void> {
  await page.addInitScript(({ top, bottom, left, right }) => {
    const apply = () => {
      const styleId = "__pw_ios_safe_area__";
      let el = document.getElementById(styleId);
      if (!el) {
        el = document.createElement("style");
        el.id = styleId;
        (document.head ?? document.documentElement).appendChild(el);
      }
      el.textContent = `:root { --safe-top: ${top}px !important; --safe-bottom: ${bottom}px !important; --safe-left: ${left}px !important; --safe-right: ${right}px !important; }`;
    };
    if (document.documentElement) apply();
    document.addEventListener("DOMContentLoaded", apply, { once: true });
  }, safeArea);
}

/** Dynamically updates injected safe-area CSS custom properties on an already-loaded page. */
async function updateSafeAreaCssNow(
  page: Page,
  safeArea: { top: number; bottom: number; left: number; right: number },
): Promise<void> {
  await page.evaluate(({ top, bottom, left, right }) => {
    const styleId = "__pw_ios_safe_area__";
    let el = document.getElementById(styleId);
    if (!el) {
      el = document.createElement("style");
      el.id = styleId;
      (document.head ?? document.documentElement).appendChild(el);
    }
    el.textContent = `:root { --safe-top: ${top}px !important; --safe-bottom: ${bottom}px !important; --safe-left: ${left}px !important; --safe-right: ${right}px !important; }`;
  }, safeArea);
}

/**
 * Installs a hydration-safe mock of the native iOS `WKScriptMessageHandlerWithReply` bridge
 * (`window.webkit.messageHandlers.diversifiedBridge`) and frozen `__DIVERSIFIED_NATIVE_ENV__`.
 */
async function installMockIosBridge(
  page: Page,
  safeArea: { top: number; bottom: number; left: number; right: number },
): Promise<void> {
  await page.addInitScript((insets) => {
    const calls: Array<{ ts: number; envelope: unknown }> = [];
    (window as unknown as Record<string, unknown>).__IOS_BRIDGE_CALLS__ = calls;
    (window as unknown as Record<string, unknown>).__DIVERSIFIED_NATIVE_ENV__ = Object.freeze({
      protocolVersion: 1,
      platform: "ios",
      iosVersion: "18.5",
      appVersion: "2.0.0",
      buildNumber: "1",
      safeArea: insets,
      notificationStatus: "authorized",
      features: {
        liveActivities: true,
        dynamicIsland: insets.top >= 59 || insets.left >= 59,
        widgets: true,
        haptics: true,
        coreHaptics: true,
        appleSignIn: true,
        webAuthSession: true,
        nativeShare: true,
        nativeFileImport: true,
        pushNotifications: true,
        spotlight: true,
        appIntents: true,
        liquidGlass: false,
      },
    });
    (window as unknown as Record<string, unknown>).webkit = {
      messageHandlers: {
        diversifiedBridge: {
          postMessage: async (envelope: {
            method?: string;
            payload?: Record<string, unknown>;
          }) => {
            calls.push({ ts: performance.now(), envelope: structuredClone(envelope) });
            if (envelope?.method === "liveActivity.start") {
              return {
                ok: true,
                data: {
                  started: true,
                  activityId: `act-${String(envelope.payload?.lessonId ?? "lesson")}`,
                },
              };
            }
            if (envelope?.method === "capabilities.get") {
              return {
                ok: true,
                data: (window as unknown as Record<string, unknown>).__DIVERSIFIED_NATIVE_ENV__,
              };
            }
            return { ok: true, data: { ok: true } };
          },
        },
      },
    };
  }, safeArea);
}

/**
 * Installs a controllable `window.visualViewport` shim BEFORE React mounts `useVisualViewport`
 * so Test 5 can simulate portrait (302px) / landscape (176px) keyboards and the iOS 26
 * post-dismissal `offsetTop = 48px` scroll drift bug deterministically in WebKit.
 */
async function installVisualViewportShim(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const target = new EventTarget();
    let mockHeight = window.innerHeight;
    let mockWidth = window.innerWidth;
    let mockOffsetTop = 0;

    const mockVV = {
      get width() {
        return mockWidth;
      },
      get height() {
        return mockHeight;
      },
      get offsetTop() {
        return mockOffsetTop;
      },
      get offsetLeft() {
        return 0;
      },
      get pageTop() {
        return mockOffsetTop;
      },
      get pageLeft() {
        return 0;
      },
      get scale() {
        return 1;
      },
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      dispatchEvent: target.dispatchEvent.bind(target),
    };

    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      get: () => mockVV,
    });

    (window as unknown as Record<string, unknown>).__setMockKeyboard = (
      kbHeight: number,
      offsetTop = 0,
    ) => {
      mockWidth = window.innerWidth;
      mockHeight = Math.max(120, window.innerHeight - kbHeight);
      mockOffsetTop = offsetTop;
      target.dispatchEvent(new Event("resize"));
      target.dispatchEvent(new Event("scroll"));
    };
  });
}

/** Switches Light/Dark theme deterministically across all routes (including pages where ThemeToggle is inside a drawer). */
async function applyTheme(page: Page, theme: "light" | "dark"): Promise<void> {
  await page.emulateMedia({ colorScheme: theme });
  await page.evaluate((nextTheme) => {
    try {
      window.localStorage.setItem("ragbot-theme", nextTheme);
    } catch {
      // Ignore storage restrictions.
    }
    const isDark = nextTheme === "dark";
    const root = document.documentElement;
    root.classList.toggle("dark", isDark);
    root.dataset.theme = nextTheme;
    root.style.colorScheme = nextTheme;
  }, theme);
  await page.evaluate(async () => {
    const running = document
      .getAnimations()
      .filter((anim) => anim instanceof CSSTransition && anim.playState === "running");
    await Promise.all(running.map((anim) => anim.finished.catch(() => undefined)));
  });
}

/** Reads the computed blur radius (in px) from backdropFilter / webkitBackdropFilter. */
function parseBlurPx(filterValue: string): number | null {
  const match = /blur\(([0-9.]+)px\)/i.exec(filterValue);
  return match ? Number.parseFloat(match[1]!) : null;
}

/** Switches mobile portrait pane tab and waits for the 280ms CSS spring slide transition to settle. */
async function switchMobilePane(page: Page, label: "Tutor" | "Visual"): Promise<void> {
  const tab = page.getByRole("tab", { name: label });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await page.evaluate(async () => {
    const track = document.querySelector<HTMLElement>("[data-mobile-pane]");
    if (!track) return;
    const anims = track.getAnimations();
    await Promise.all(anims.map((a) => a.finished.catch(() => undefined)));
  });
}

/** Measures effective touch target size (max of element rect and `::after` hit-slop rect). */
async function measureEffectiveTouchBoxes(
  page: Page,
  selectors: readonly string[],
): Promise<Array<{ selector: string; name: string; width: number; height: number }>> {
  return page.evaluate((sels) => {
    const results: Array<{ selector: string; name: string; width: number; height: number }> = [];
    for (const sel of sels) {
      const nodes = Array.from(document.querySelectorAll<HTMLElement>(sel));
      for (const el of nodes) {
        if (el.closest("[inert]")) continue;
        const cs = window.getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") continue;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 1 || rect.height <= 1) continue;
        // Skip off-screen elements in horizontal tracks
        if (rect.right <= 0 || rect.left >= window.innerWidth) continue;

        let effW = rect.width;
        let effH = rect.height;

        const afterCs = window.getComputedStyle(el, "::after");
        if (afterCs.content && afterCs.content !== "none" && afterCs.position === "absolute") {
          const aw = Number.parseFloat(afterCs.width);
          const ah = Number.parseFloat(afterCs.height);
          if (Number.isFinite(aw) && aw > effW) effW = aw;
          if (Number.isFinite(ah) && ah > effH) effH = ah;
        }

        const name =
          el.getAttribute("aria-label") ||
          el.getAttribute("data-testid") ||
          (el.textContent ?? "").trim().slice(0, 32) ||
          sel;
        results.push({ selector: sel, name, width: effW, height: effH });
      }
    }
    return results;
  }, [...selectors]);
}

/** Audits every visible text `<input>` / `<textarea>` on the page for `font-size >= 16px` (prevents iOS auto-zoom). */
async function assertAllTextInputsAtLeast16px(page: Page, contextLabel: string): Promise<number> {
  const inputs = await page.evaluate(() => {
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>(
        'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="hidden"]):not([type="file"]), textarea, select',
      ),
    );
    const audited: Array<{ name: string; fontSize: number }> = [];
    for (const el of nodes) {
      if (el.closest("[inert]")) continue;
      const cs = window.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) continue;
      if (rect.right <= 0 || rect.left >= window.innerWidth) continue;
      const fontSize = Number.parseFloat(cs.fontSize);
      const name =
        el.getAttribute("aria-label") ||
        el.getAttribute("name") ||
        el.getAttribute("placeholder") ||
        el.tagName;
      audited.push({ name, fontSize });
    }
    return audited;
  });

  for (const item of inputs) {
    expect(
      item.fontSize,
      `iOS auto-zoom violation on ${contextLabel}: input "${item.name}" has font-size ${item.fontSize}px < 16px`,
    ).toBeGreaterThanOrEqual(16);
  }
  return inputs.length;
}

test.describe("iPhone Mobile WebKit, Dynamic Island & ActivityKit Full 6-Part Suite", () => {
  test("1. All routes: zero overflow Light & Dark, viewport-fit=cover, --paper match, <=20px WebKit glass, AASA & manifest", async ({
    page,
    request,
  }, testInfo) => {
    const profile = getProfile(testInfo.project.name);
    await injectSafeAreaCss(page, profile.safeArea);

    // Verify AASA (both well-known and root rewrite) and PWA manifest return 200 JSON without redirects.
    const aasaRes = await request.get("/.well-known/apple-app-site-association", {
      maxRedirects: 0,
    });
    expect(aasaRes.status()).toBe(200);
    expect(aasaRes.headers()["content-type"]).toContain("application/json");
    const aasaBody = await aasaRes.json();
    expect(aasaBody.applinks?.details?.[0]?.appIDs?.length).toBeGreaterThan(0);

    const rootAasaRes = await request.get("/apple-app-site-association", { maxRedirects: 0 });
    expect(rootAasaRes.status()).toBe(200);
    expect(rootAasaRes.headers()["content-type"]).toContain("application/json");

    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifestJson = await manifestRes.json();
    expect(manifestJson.display).toBe("standalone");
    expect(manifestJson.start_url).toBe("/learn");

    const routes = [
      "/",
      "/curriculum",
      "/how-it-works",
      "/login",
      "/privacy",
      "/terms",
      "/history",
      "/learn",
      LESSON_1_URL,
      `${SIGNED_IN_URL}/learn`,
    ] as const;

    for (const route of routes) {
      await page.goto(route);
      if (route.includes("/learn/accounting")) {
        await lessonWorkspaceReady(page);
        await settled(page);
      } else {
        await page.waitForLoadState("networkidle");
      }

      // Viewport meta check: viewport-fit=cover without disabling zoom.
      const viewportMeta = await page.locator('meta[name="viewport"]').getAttribute("content");
      expect(viewportMeta, `Missing viewport-fit=cover on ${route}`).toContain("viewport-fit=cover");
      expect(viewportMeta).not.toContain("user-scalable=no");
      expect(viewportMeta).not.toContain("maximum-scale=1");

      for (const theme of ["light", "dark"] as const) {
        await applyTheme(page, theme);

        const metrics = await page.evaluate(() => {
          const root = document.documentElement;
          const body = document.body;
          const scrollWidth = Math.max(root.scrollWidth, body ? body.scrollWidth : 0);
          const innerWidth = window.innerWidth;

          // Resolve var(--paper) to computed rgb(...) string via a temporary probe node.
          const probe = document.createElement("div");
          probe.style.backgroundColor = "var(--paper)";
          probe.style.position = "fixed";
          probe.style.visibility = "hidden";
          document.body.appendChild(probe);
          const expectedPaper = window.getComputedStyle(probe).backgroundColor;
          probe.remove();

          const htmlBg = window.getComputedStyle(root).backgroundColor;
          const bodyBg = window.getComputedStyle(body).backgroundColor;

          const glassHeader = document.querySelector<HTMLElement>(
            "header.lg-glass-bar, header.rex-glass-nav, header",
          );
          let backdropFilter = "none";
          if (glassHeader) {
            const hcs = window.getComputedStyle(glassHeader);
            backdropFilter =
              hcs.getPropertyValue("-webkit-backdrop-filter") ||
              hcs.backdropFilter ||
              "none";
          }

          const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
          return {
            scrollWidth,
            innerWidth,
            expectedPaper,
            htmlBg,
            bodyBg,
            backdropFilter,
            hasGlassBar: Boolean(document.querySelector("header.lg-glass-bar, header.rex-glass-nav")),
            coarsePointer,
          };
        });

        expect(
          metrics.scrollWidth,
          `Horizontal overflow on ${route} (${theme}, ${profile.label}): scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
        ).toBeLessThanOrEqual(metrics.innerWidth + 1);
        expect(metrics.htmlBg, `html bg != var(--paper) on ${route} (${theme})`).toBe(
          metrics.expectedPaper,
        );
        expect(metrics.bodyBg, `body bg != var(--paper) on ${route} (${theme})`).toBe(
          metrics.expectedPaper,
        );

        if (metrics.hasGlassBar) {
          expect(
            metrics.backdropFilter,
            `Expected active -webkit-backdrop-filter on ${route} (${theme})`,
          ).not.toBe("none");
          const blurPx = parseBlurPx(metrics.backdropFilter);
          expect(blurPx, `Expected numeric blur(...) on ${route} (${theme})`).not.toBeNull();
          if (metrics.coarsePointer) {
            expect(
              blurPx!,
              `Coarse-pointer blur cap exceeded on ${route} (${theme}): ${blurPx}px > 20px`,
            ).toBeLessThanOrEqual(20);
          }
        }
      }
    }
  });

  test("2. Dynamic Island & Home Indicator safe-area clearance, iPhone Air 68px check, landscape 44/56 split & hidden closed sheets", async ({
    page,
    request,
  }, testInfo) => {
    const profile = getProfile(testInfo.project.name);
    await resetOfflineLearner(request);
    await injectSafeAreaCss(page, profile.safeArea);

    await page.goto(LESSON_1_URL);
    await lessonWorkspaceReady(page);
    await settled(page);

    // Closed SourcesSheet (#evidence-drawer) must be hidden / display: none (Safari 26 edge sampling).
    const closedDrawer = await page.evaluate(() => {
      const el = document.getElementById("evidence-drawer");
      if (!el) return { exists: false, hidden: true, display: "none" };
      const cs = window.getComputedStyle(el);
      return {
        exists: true,
        hidden: el.hasAttribute("hidden") || cs.display === "none",
        display: cs.display,
      };
    });
    expect(closedDrawer.hidden, "Closed #evidence-drawer must be hidden / display: none").toBe(true);

    // Check top header safe-area clearance + Dynamic Island non-intersection + side/bottom clearance.
    const auditClearance = async (
      safeArea: { top: number; bottom: number; left: number; right: number },
      islandRect: IosDeviceProfile["dynamicIslandRect"],
      label: string,
    ) => {
      const report = await page.evaluate(
        ({ insets, island }) => {
          const vw = window.innerWidth;
          const vh = window.innerHeight;
          const header = document.querySelector<HTMLElement>("header.lg-glass-bar");
          const headerRect = header ? header.getBoundingClientRect() : null;

          const violations: string[] = [];
          const controls = Array.from(
            document.querySelectorAll<HTMLElement>(
              'header a, header button, [data-testid="studio-mobile-dock"] button, [data-testid="sources-trigger"]',
            ),
          );
          for (const el of controls) {
            if (el.closest("[inert]")) continue;
            const cs = window.getComputedStyle(el);
            if (cs.display === "none" || cs.visibility === "hidden") continue;
            const rect = el.getBoundingClientRect();
            if (rect.width <= 1 || rect.height <= 1) continue;
            const name =
              el.getAttribute("aria-label") ||
              el.getAttribute("data-testid") ||
              (el.textContent ?? "").trim().slice(0, 28);

            if (rect.top < insets.top - 1) {
              violations.push(`"${name}" intrudes top safe-area (y=${rect.top.toFixed(1)} < ${insets.top})`);
            }
            if (rect.left < insets.left - 1) {
              violations.push(`"${name}" intrudes left safe-area (x=${rect.left.toFixed(1)} < ${insets.left})`);
            }
            if (rect.right > vw - insets.right + 1) {
              violations.push(
                `"${name}" intrudes right safe-area (right=${rect.right.toFixed(1)} > ${vw - insets.right})`,
              );
            }
            if (rect.bottom > vh - insets.bottom + 1) {
              violations.push(
                `"${name}" intrudes bottom Home Indicator (bottom=${rect.bottom.toFixed(1)} > ${vh - insets.bottom})`,
              );
            }
            if (island) {
              const ox = Math.min(rect.right, island.x + island.width) - Math.max(rect.left, island.x);
              const oy = Math.min(rect.bottom, island.y + island.height) - Math.max(rect.top, island.y);
              if (ox > 1 && oy > 1) {
                violations.push(`"${name}" intersects hardware Dynamic Island pill`);
              }
            }
          }
          return {
            headerTop: headerRect?.top ?? -1,
            violations,
          };
        },
        { insets: safeArea, island: islandRect },
      );

      expect(report.headerTop, `Header should bleed from y=0 (${label})`).toBeLessThanOrEqual(1);
      expect(report.violations, `Safe-area clearance failures (${label}):\n${report.violations.join("\n")}`).toEqual(
        [],
      );
    };

    await auditClearance(profile.safeArea, profile.dynamicIslandRect, profile.label);

    if (profile.orientation === "portrait") {
      // Portrait mode: floating bottom dock visible, clears Home Indicator, does not overlap Composer.
      const dock = shown(page, "studio-mobile-dock");
      await expect(dock).toBeVisible();
      const composer = page.getByRole("form", { name: "Ask a question" });
      await expect(composer).toBeVisible();
      assertNoOverlap(await composer.boundingBox(), await dock.boundingBox(), "Composer vs bottom dock");

      // Open LessonStepPopover -> clears safe areas -> close via Escape.
      await shown(page, "lesson-step-trigger").click();
      await expect(page.getByRole("navigation", { name: "Lesson steps" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("navigation", { name: "Lesson steps" })).toHaveCount(0);

      // Open SyllabusDrawer -> clears safe areas -> close via Escape.
      await shown(page, "lesson-breadcrumb-trigger").click();
      await expect(page.getByRole("complementary", { name: "Course syllabus" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("complementary", { name: "Course syllabus" })).toHaveCount(0);

      // Open SourcesSheet -> visible -> close via Escape -> verify hidden again.
      const sourcesBtn = shown(page, "sources-trigger");
      if ((await sourcesBtn.count()) > 0) {
        await sourcesBtn.first().click();
        await expect(page.locator("#evidence-drawer")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.locator("#evidence-drawer")).toBeHidden();
      }

      // Bonus iPhone Air 420x912 (68px top Dynamic Island) stress check inside webkit-iphone-16-pro.
      if (testInfo.project.name === "webkit-iphone-16-pro") {
        const airSafeArea = { top: 68, bottom: 34, left: 0, right: 0 };
        const airIsland = { x: 147, y: 20, width: 126, height: 37 };
        await page.setViewportSize({ width: 420, height: 912 });
        await updateSafeAreaCssNow(page, airSafeArea);
        await auditClearance(airSafeArea, airIsland, "iPhone Air 420x912 (68px top)");
      }
    } else {
      // Landscape mode (852x393): compact 44/56 split active, both panes visible, bottom dock hidden.
      const splitRoot = page.locator('[data-layout-mode="landscape-split"]');
      await expect(splitRoot).toBeVisible();
      const leftPane = splitRoot.locator('[data-pane="left"]');
      const rightPane = splitRoot.locator('[data-pane="right"]');
      await expect(leftPane).toBeVisible();
      await expect(rightPane).toBeVisible();
      await expect(page.locator('[data-testid="studio-mobile-dock"]')).toBeHidden();

      const leftBox = await leftPane.boundingBox();
      const rightBox = await rightPane.boundingBox();
      expect(leftBox).not.toBeNull();
      expect(rightBox).not.toBeNull();
      const totalWidth = leftBox!.width + rightBox!.width;
      const leftPct = (leftBox!.width / totalWidth) * 100;
      expect(leftPct, "Expected ~44/56 compact landscape split").toBeGreaterThanOrEqual(40);
      expect(leftPct, "Expected ~44/56 compact landscape split").toBeLessThanOrEqual(48);
    }
  });

  test("3. >= 44x44px effective touch targets & >= 16px anti-auto-zoom inputs (portrait & landscape)", async ({
    page,
    request,
  }, testInfo) => {
    const profile = getProfile(testInfo.project.name);
    await resetOfflineLearner(request);
    await injectSafeAreaCss(page, profile.safeArea);

    // 3a. Lesson 1 Studio: Composer textarea + primary controls + touch targets.
    await page.goto(LESSON_1_URL);
    await lessonWorkspaceReady(page);
    await settled(page);

    const studioInputCount = await assertAllTextInputsAtLeast16px(page, "Lesson 1 Studio");
    expect(studioInputCount).toBeGreaterThanOrEqual(1);

    const primaryStudioSelectors =
      profile.orientation === "portrait"
        ? [
            '[data-testid="still-confused-btn"]',
            "[data-cta]",
            'form[aria-label="Ask a question"] button[type="submit"]',
            '[data-testid="studio-mobile-dock"] [role="tab"]',
            '[data-testid="sources-trigger"]',
          ]
        : [
            '[data-testid="still-confused-btn"]',
            "[data-cta]",
          ];
    const primaryStudioBoxes = await measureEffectiveTouchBoxes(page, primaryStudioSelectors);
    expect(primaryStudioBoxes.length).toBeGreaterThan(0);
    for (const box of primaryStudioBoxes) {
      expect(
        box.height,
        `Touch target "${box.name}" height ${box.height.toFixed(1)}px < 44px (${profile.label})`,
      ).toBeGreaterThanOrEqual(43);
      expect(
        box.width,
        `Touch target "${box.name}" width ${box.width.toFixed(1)}px < 44px (${profile.label})`,
      ).toBeGreaterThanOrEqual(43);
    }

    // Compact header pills use `h-8` + `::after` hit-slop (42px on 1px-bordered pills).
    const headerPillSelectors =
      profile.orientation === "landscape"
        ? [
            '[data-testid="lesson-breadcrumb-trigger"]',
            '[data-testid="lesson-step-trigger"]',
            '[data-testid="sources-trigger"]',
          ]
        : [
            '[data-testid="lesson-breadcrumb-trigger"]',
            '[data-testid="lesson-step-trigger"]',
          ];
    const headerPillBoxes = await measureEffectiveTouchBoxes(page, headerPillSelectors);
    expect(headerPillBoxes.length).toBeGreaterThan(0);
    for (const box of headerPillBoxes) {
      expect(
        box.height,
        `Header pill "${box.name}" height ${box.height.toFixed(1)}px < 42px (${profile.label})`,
      ).toBeGreaterThanOrEqual(42);
      expect(
        box.width,
        `Header pill "${box.name}" width ${box.width.toFixed(1)}px < 44px (${profile.label})`,
      ).toBeGreaterThanOrEqual(43);
    }

    // 3b. ValuationCalculator & LessonAssessmentCard numeric inputs (>= 16px in current orientation).
    await page.route("**/api/rag/api/course/lessons/*/turn", async (route) => {
      const body = route.request().postDataJSON() as { message?: string } | null;
      const targetName = body?.message?.includes("Assessment")
        ? "LessonAssessmentCard"
        : "ValuationCalculator";
      const fixture = ALL_17_WIDGET_FIXTURES.find((item) => item.name === targetName)!;
      await route.fulfill({
        status: 200,
        headers: { "content-type": "text/event-stream; charset=utf-8" },
        body: buildWidgetTurnSseBody(fixture),
      });
    });

    const composer = page.getByRole("form", { name: "Ask a question" });
    const textarea = composer.getByRole("textbox");

    for (const widgetLabel of ["ValuationCalculator", "LessonAssessmentCard"] as const) {
      if (profile.orientation === "portrait") {
        await switchMobilePane(page, "Tutor");
      }
      await textarea.fill(`Render ${widgetLabel}`);
      await composer.getByRole("button", { name: "Send" }).click();
      await settled(page);
      if (profile.orientation === "portrait") {
        await switchMobilePane(page, "Visual");
      }
      await expect(seen(page, `[data-widget="${widgetLabel}"]`)).toBeVisible();
      const count = await assertAllTextInputsAtLeast16px(page, `${widgetLabel} (${profile.label})`);
      expect(count, `Expected text/numeric input inside ${widgetLabel}`).toBeGreaterThanOrEqual(1);
    }
    await page.unroute("**/api/rag/api/course/lessons/*/turn");

    // 3c. CurriculumExplorer search input (>= 16px).
    await page.goto("/curriculum");
    await page.waitForLoadState("networkidle");
    const currInputCount = await assertAllTextInputsAtLeast16px(page, `/curriculum (${profile.label})`);
    expect(currInputCount, "Expected CurriculumExplorer search input").toBeGreaterThanOrEqual(1);

    // 3d. Login page: Apple & Google buttons (>= 44px) + InlineMagicAuthForm email input (>= 16px).
    await page.goto("/login");
    await page.waitForLoadState("networkidle");
    const loginInputCount = await assertAllTextInputsAtLeast16px(page, `/login (${profile.label})`);
    expect(loginInputCount, "Expected InlineMagicAuthForm email input on /login").toBeGreaterThanOrEqual(1);
    const loginButtons = await measureEffectiveTouchBoxes(page, [
      'main button[type="button"]',
      'main button[type="submit"]',
    ]);
    expect(loginButtons.length).toBeGreaterThan(0);
    for (const btn of loginButtons) {
      expect(btn.height, `Login button "${btn.name}" height < 44px`).toBeGreaterThanOrEqual(43);
    }
  });

  test("4. All 17 A2UI widgets: zero page overflow, safe-area right fit, bounded internal scrollers & touch/input checks", async ({
    page,
    request,
  }, testInfo) => {
    const profile = getProfile(testInfo.project.name);
    await resetOfflineLearner(request);
    await injectSafeAreaCss(page, profile.safeArea);

    // Serve 1x1 PNG for SlideDeckViewer fixture URLs so zero 404 console/network diagnostics fire.
    await page.route("**/api/rag/api/assets/**", async (route) => {
      await route.fulfill({
        status: 200,
        headers: { "content-type": "image/png" },
        body: ONE_PX_PNG,
      });
    });

    let activeWidgetIndex = 0;
    await page.route("**/api/rag/api/course/lessons/*/turn", async (route) => {
      const fixture = ALL_17_WIDGET_FIXTURES[activeWidgetIndex] ?? ALL_17_WIDGET_FIXTURES[0]!;
      await route.fulfill({
        status: 200,
        headers: { "content-type": "text/event-stream; charset=utf-8" },
        body: buildWidgetTurnSseBody(fixture),
      });
    });

    await page.goto(LESSON_1_URL);
    await lessonWorkspaceReady(page);
    await settled(page);

    const composer = page.getByRole("form", { name: "Ask a question" });
    const textarea = composer.getByRole("textbox");

    for (let i = 0; i < ALL_17_WIDGET_FIXTURES.length; i += 1) {
      const fixture = ALL_17_WIDGET_FIXTURES[i]!;
      activeWidgetIndex = i;

      if (i > 0) {
        if (profile.orientation === "portrait") {
          await switchMobilePane(page, "Tutor");
        }
        await textarea.fill(`Show widget ${i + 1}: ${fixture.name}`);
        await composer.getByRole("button", { name: "Send" }).click();
        await settled(page);
      }

      if (profile.orientation === "portrait") {
        await switchMobilePane(page, "Visual");
      }

      const widgetLoc = seen(page, `[data-widget="${fixture.name}"]`);
      await expect(widgetLoc, `Widget ${fixture.name} failed to render`).toBeVisible();

      const audit = await page.evaluate(
        ({ widgetName, safeRight }) => {
          const vw = window.innerWidth;
          const scrollWidth = Math.max(
            document.documentElement.scrollWidth,
            document.body?.scrollWidth ?? 0,
          );
          const card = document.querySelector<HTMLElement>(`[data-widget="${widgetName}"]`);
          const cardRect = card ? card.getBoundingClientRect() : null;

          const scrollerIssues: string[] = [];
          const inputIssues: string[] = [];
          if (card) {
            const descendants = Array.from(card.querySelectorAll<HTMLElement>("*"));
            for (const el of descendants) {
              const cs = window.getComputedStyle(el);
              if (cs.display === "none" || cs.visibility === "hidden") continue;

              // Any horizontally scrolling internal container must isolate overscroll horizontally.
              if (
                (cs.overflowX === "auto" || cs.overflowX === "scroll") &&
                el.scrollWidth > el.clientWidth + 4
              ) {
                const obx = cs.overscrollBehaviorX;
                if (obx !== "contain" && obx !== "none") {
                  scrollerIssues.push(
                    `${el.tagName}.${el.className.toString().slice(0, 40)} missing overscroll-behavior-x: contain (got ${obx})`,
                  );
                }
              }

              if (
                (el.tagName === "INPUT" &&
                  !["checkbox", "radio", "range", "hidden"].includes(
                    (el as HTMLInputElement).type,
                  )) ||
                el.tagName === "TEXTAREA"
              ) {
                const fs = Number.parseFloat(cs.fontSize);
                if (fs < 16) {
                  inputIssues.push(`${el.tagName} fontSize=${fs}px < 16px`);
                }
              }
            }
          }

          return {
            vw,
            scrollWidth,
            cardRight: cardRect?.right ?? -1,
            maxAllowedRight: vw - safeRight + 2,
            scrollerIssues,
            inputIssues,
          };
        },
        { widgetName: fixture.name, safeRight: profile.safeArea.right },
      );

      expect(
        audit.scrollWidth,
        `Page horizontal overflow with ${fixture.name} (${profile.label}): ${audit.scrollWidth} > ${audit.vw}`,
      ).toBeLessThanOrEqual(audit.vw + 1);
      expect(
        audit.cardRight,
        `${fixture.name} card overflows right safe area (${audit.cardRight.toFixed(1)} > ${audit.maxAllowedRight})`,
      ).toBeLessThanOrEqual(audit.maxAllowedRight);
      expect(
        audit.scrollerIssues,
        `Unbounded horizontal scroller in ${fixture.name}:\n${audit.scrollerIssues.join("\n")}`,
      ).toEqual([]);
      expect(
        audit.inputIssues,
        `Sub-16px input inside ${fixture.name}:\n${audit.inputIssues.join("\n")}`,
      ).toEqual([]);
    }
  });

  test("5. visualViewport software keyboard open (302px portrait / 176px landscape) & iOS 26 offsetTop=48px dismissal recovery", async ({
    page,
    request,
  }, testInfo) => {
    const profile = getProfile(testInfo.project.name);
    await resetOfflineLearner(request);
    await injectSafeAreaCss(page, profile.safeArea);
    await installVisualViewportShim(page);

    await page.goto(LESSON_1_URL);
    await lessonWorkspaceReady(page);
    await settled(page);

    const composer = page.getByRole("form", { name: "Ask a question" });
    const textarea = composer.getByRole("textbox");
    await expect(textarea).toBeVisible();

    const kbHeight = profile.orientation === "portrait" ? 302 : 176;
    const viewport = page.viewportSize()!;

    // 1. Focus Composer and open simulated iOS software keyboard.
    await textarea.focus();
    await page.evaluate((kb) => {
      (window as unknown as { __setMockKeyboard: (h: number, ot?: number) => void }).__setMockKeyboard(
        kb,
        0,
      );
    }, kbHeight);

    const openState = await page.evaluate(() => {
      const root = document.documentElement;
      return {
        keyboardOpen: root.dataset.keyboardOpen,
        vvh: root.style.getPropertyValue("--vvh"),
        kbVar: root.style.getPropertyValue("--keyboard-height"),
      };
    });
    expect(openState.keyboardOpen).toBe("true");
    expect(openState.vvh).toBe(`${viewport.height - kbHeight}px`);
    expect(openState.kbVar).toBe(`${kbHeight}px`);

    if (profile.orientation === "portrait") {
      await expect(page.locator('[data-testid="studio-mobile-dock"]')).toBeHidden();
    }

    const openComposerBox = await composer.boundingBox();
    expect(openComposerBox).not.toBeNull();
    expect(openComposerBox!.y).toBeGreaterThanOrEqual(profile.safeArea.top - 1);
    expect(
      openComposerBox!.y + openComposerBox!.height,
      `Composer occluded by simulated ${kbHeight}px keyboard`,
    ).toBeLessThanOrEqual(viewport.height - kbHeight + 4);

    // 2. Dismiss keyboard with simulated iOS 26 WKWebView offsetTop = 48px drift bug + blur.
    await textarea.blur();
    await page.evaluate(() => {
      (window as unknown as { __setMockKeyboard: (h: number, ot?: number) => void }).__setMockKeyboard(
        0,
        48,
      );
    });
    await page.waitForTimeout(220);

    const restoredState = await page.evaluate(() => {
      const root = document.documentElement;
      return {
        keyboardOpen: root.dataset.keyboardOpen,
        vvh: root.style.getPropertyValue("--vvh"),
        scrollY: window.scrollY,
      };
    });
    expect(restoredState.keyboardOpen).toBe("false");
    expect(restoredState.vvh).toBe("100dvh");
    expect(restoredState.scrollY).toBe(0);

    if (profile.orientation === "portrait") {
      const dock = shown(page, "studio-mobile-dock");
      await expect(dock).toBeVisible();
      const restoredDockBox = await dock.boundingBox();
      const restoredComposerBox = await composer.boundingBox();
      expect(restoredDockBox).not.toBeNull();
      expect(restoredDockBox!.y + restoredDockBox!.height).toBeLessThanOrEqual(
        viewport.height - profile.safeArea.bottom + 1,
      );
      assertNoOverlap(restoredComposerBox, restoredDockBox, "Restored Composer vs bottom dock");
    }
  });

  test("6. Real offline SSE Lesson 1 + Confusion + Mastery Test -> mocked diversifiedBridge Live Activity lifecycle, coalescing & <2048B ceiling", async ({
    page,
    request,
  }, testInfo) => {
    const profile = getProfile(testInfo.project.name);
    await resetOfflineLearner(request);
    await injectSafeAreaCss(page, profile.safeArea);
    await installMockIosBridge(page, profile.safeArea);

    const readBridgeCalls = (): Promise<BridgeRecordedCall[]> =>
      page.evaluate(
        () =>
          ((window as unknown as { __IOS_BRIDGE_CALLS__?: BridgeRecordedCall[] })
            .__IOS_BRIDGE_CALLS__ ?? []) as BridgeRecordedCall[],
      );

    // 1. Navigate to real offline Lesson 1 -> welcome_lesson streams >10 answer_delta frames -> done.
    await page.goto(LESSON_1_URL);
    await lessonWorkspaceReady(page);
    await settled(page);

    // Native host suppresses WebSessionStatusPill fallback.
    await expect(page.locator('[data-testid="web-session-status-pill"]')).toHaveCount(0);

    const afterWelcomeCalls = await readBridgeCalls();
    const startCalls = afterWelcomeCalls.filter((c) => c.envelope.method === "liveActivity.start");
    expect(startCalls, "Expected exactly 1 liveActivity.start call for Lesson 1").toHaveLength(1);
    expect(startCalls[0]!.envelope.v).toBe(1);
    expect(startCalls[0]!.envelope.payload).toMatchObject({
      courseSlug: "accounting",
      courseCode: "ACC-101",
      lessonId: LESSON_1,
      totalSteps: 4,
    });

    // Anti-spam coalescing: zero consecutive duplicate liveActivity.update calls and no
    // per-token streaming spam across the >10-chunk answer_delta burst (<= 1 burst transition
    // before composing_ui and <= 2 total streaming updates across the full welcome turn).
    const welcomeUpdates = afterWelcomeCalls.filter(
      (c) => c.envelope.method === "liveActivity.update",
    );
    for (let idx = 1; idx < welcomeUpdates.length; idx += 1) {
      const prev = JSON.stringify(welcomeUpdates[idx - 1]!.envelope.payload.state);
      const curr = JSON.stringify(welcomeUpdates[idx]!.envelope.payload.state);
      expect(curr, `Consecutive duplicate liveActivity.update at index ${idx}`).not.toBe(prev);
    }
    const streamingUpdates = welcomeUpdates.filter(
      (c) =>
        (c.envelope.payload.state as { tutorPhase?: string } | undefined)?.tutorPhase === "streaming",
    );
    expect(
      streamingUpdates.length,
      `Expected <= 2 coalesced streaming updates across >10 answer_delta frames, got ${streamingUpdates.length}`,
    ).toBeLessThanOrEqual(2);

    // 2. Tap "Simpler visual" (`still-confused-btn`) -> asserts isConfusionMode: true & updated widget name.
    await shown(page, "still-confused-btn").click();
    await settled(page);

    const afterConfusionCalls = await readBridgeCalls();
    const confusionUpdates = afterConfusionCalls.filter(
      (c) =>
        c.envelope.method === "liveActivity.update" &&
        (c.envelope.payload.state as { isConfusionMode?: boolean } | undefined)?.isConfusionMode ===
          true,
    );
    expect(confusionUpdates.length, "Expected liveActivity.update with isConfusionMode: true").toBeGreaterThanOrEqual(
      1,
    );
    const settledConfusion = confusionUpdates.at(-1)!.envelope.payload.state as {
      activeWidgetName?: string | null;
    };
    expect(settledConfusion.activeWidgetName).toBe("Formula Breakdown");

    // 3. Advance through Steps 2..4 -> Take Mastery Test.
    for (const index of [1, 2, 3]) {
      await expect(cta(page)).toHaveAttribute("data-cta", "next");
      await expect(cta(page)).toContainText(`Continue to: ${STEP_TITLES[index]}`);
      await cta(page).click();
      await settled(page);
    }
    await expect(cta(page)).toHaveAttribute("data-cta", "exam");
    await cta(page).click();

    const examForm = page.getByRole("form", { name: /Mastery Test$/ });
    await expect(examForm).toBeVisible();
    const questions = examForm.locator("fieldset");
    await expect(questions).toHaveCount(MASTERY_RIGHT_ANSWERS.length);

    // Answer all 5 Mastery Test questions -> verifies hoisted quizAnswered / quizTotal updates.
    for (const [idx, answer] of MASTERY_RIGHT_ANSWERS.entries()) {
      await questions
        .nth(idx)
        .getByRole("radio", { name: new RegExp(`\\. ${escapeRegex(answer)}$`) })
        .check();
    }

    const duringQuizCalls = await readBridgeCalls();
    const quizUpdates = duringQuizCalls
      .filter((c) => c.envelope.method === "liveActivity.update")
      .map((c) => c.envelope.payload.state as {
        lessonStep?: string;
        quizAnswered?: number | null;
        quizTotal?: number | null;
      })
      .filter((s) => s.lessonStep === "quiz" && typeof s.quizAnswered === "number");
    const observedAnswered = new Set(quizUpdates.map((s) => s.quizAnswered));
    expect(observedAnswered.has(1), `Expected quizAnswered=1 in ${JSON.stringify([...observedAnswered])}`).toBe(
      true,
    );
    expect(observedAnswered.has(5), `Expected quizAnswered=5 in ${JSON.stringify([...observedAnswered])}`).toBe(
      true,
    );
    expect(quizUpdates.at(-1)?.quizTotal).toBe(5);

    // 4. Submit passing Mastery Test -> verifies mastered state + widget.syncProgress.
    await examForm.getByRole("button", { name: "Submit Lesson Test" }).click();
    await expect(page.getByRole("region", { name: "Test result" })).toHaveAttribute("data-result", "passed");

    const afterPassCalls = await readBridgeCalls();
    const masteredUpdate = afterPassCalls.find(
      (c) =>
        c.envelope.method === "liveActivity.update" &&
        (c.envelope.payload.state as { lessonStep?: string; tutorPhase?: string } | undefined)
          ?.tutorPhase === "mastered",
    );
    expect(masteredUpdate, "Expected liveActivity.update with tutorPhase: mastered").toBeDefined();
    expect(masteredUpdate!.envelope.payload.state).toMatchObject({
      lessonStep: "mastery",
      tutorPhase: "mastered",
      progressPct: 100,
    });
    expect(
      Number((masteredUpdate!.envelope.payload.state as { examScorePct?: number }).examScorePct),
    ).toBeGreaterThanOrEqual(75);

    const widgetSyncCalls = afterPassCalls.filter((c) => c.envelope.method === "widget.syncProgress");
    expect(widgetSyncCalls.length, "Expected widget.syncProgress bridge calls").toBeGreaterThanOrEqual(1);
    expect(
      Number(widgetSyncCalls.at(-1)!.envelope.payload.masteredLessons),
    ).toBeGreaterThanOrEqual(1);

    // 5. Verify Swift -> JS `__diversifiedNativeEmit` deep-link & lifecycle event dispatch without cold reload.
    const emitterCheck = await page.evaluate(() => {
      const w = window as unknown as {
        __diversifiedNativeEmit?: (envelope: unknown) => void;
      };
      const installed = typeof w.__diversifiedNativeEmit === "function";
      if (installed) {
        w.__diversifiedNativeEmit!({
          event: "native:navigate",
          detail: {
            path: "/learn/accounting?lesson=acc-01-financial-statements-overview&action=quick_quiz",
            source: "live_activity",
          },
        });
        w.__diversifiedNativeEmit!({
          event: "native:lifecycleChanged",
          detail: { state: "active", isOnline: true },
        });
      }
      return { installed };
    });
    expect(emitterCheck.installed, "Expected window.__diversifiedNativeEmit to be installed").toBe(true);
    await expect(
      page,
      "Expected Swift->JS native:navigate to route client-side to quick_quiz URL",
    ).toHaveURL(/\/learn\/accounting\?lesson=acc-01-financial-statements-overview&action=quick_quiz/);

    // Dismiss celebration modal if open, then navigate back to /learn -> verifies liveActivity.end.
    if ((await shown(page, "course-completion-modal").count()) > 0) {
      await page.keyboard.press("Escape");
      await expect(shown(page, "course-completion-modal")).toHaveCount(0);
    }

    await page.getByRole("link", { name: "Back to lessons" }).click();
    await expect(page).toHaveURL(/\/learn$/);

    const finalCalls = await readBridgeCalls();
    const endCalls = finalCalls.filter((c) => c.envelope.method === "liveActivity.end");
    expect(endCalls.length, "Expected liveActivity.end when leaving Lesson 1").toBeGreaterThanOrEqual(1);
    expect(endCalls.at(-1)!.envelope.payload.lessonId).toBe(LESSON_1);

    // Strict ActivityKit payload ceiling assertion (< 2048 bytes, well under Apple's 4096-byte hard limit).
    const liveActivityCalls = finalCalls.filter((c) =>
      c.envelope.method.startsWith("liveActivity."),
    );
    expect(liveActivityCalls.length).toBeGreaterThanOrEqual(4);
    for (const call of liveActivityCalls) {
      const byteLen = new TextEncoder().encode(JSON.stringify(call.envelope.payload)).length;
      expect(
        byteLen,
        `${call.envelope.method} payload ${byteLen} bytes exceeds 2048-byte ceiling`,
      ).toBeLessThan(2048);
    }
  });
});
