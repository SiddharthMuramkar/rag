import {
  BACKEND_URL,
  expect,
  journeyReady,
  LESSON_1_URL,
  rail,
  resetOfflineLearner,
  settled,
  shown,
  SIGNED_IN_URL,
  switchTheme,
  test,
  VIEWPORTS,
} from "./fixtures";

// Accessibility, Liquid Glass Fallbacks & Auto-Scrolling Motion E2E Suite:
// 1. Keyboard-only navigation & focus hygiene:
//    - Skip-to-content link -> #main-content on / and /learn.
//    - Mobile drawer (390x844) Tab/Shift+Tab focus trap + Escape restoration.
//    - SyllabusDrawer, SourcesSheet, Lesson options (•••) popover, Signed-in Account popover,
//      and ResizableSplitPane keyboard resizing (ArrowLeft/ArrowRight/Home/End/Enter + dblclick).
// 2. prefers-reduced-motion: reduce on /, /learn, and /learn/accounting (Hero does NOT advance).
// 3. prefers-reduced-transparency: reduce via Chromium CDP Emulation.setEmulatedMedia on / and
//    /learn/accounting verifying .lg-glass / .rex-glass-nav / .lg-glass-sheet opaque fallback
//    (`backdropFilter === "none"`).
// 4. Auto-scrolling Hero Story: smooth chapter progression without shifting window.scrollY,
//    IntersectionObserver off-screen pause, and immediate pause on hover/click/slider interaction.

test.describe("Keyboard accessibility, Liquid Glass transparency fallbacks & Hero motion discipline", () => {
  test.beforeAll(async ({ request }) => {
    await resetOfflineLearner(request, BACKEND_URL);
  });

  test("skip-to-content link works on / and /learn, and mobile drawer traps Tab & restores focus on Escape", async ({
    page,
  }) => {
    // 1. Skip-to-content on /
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.goto("/");
    await page.keyboard.press("Tab");
    const skipHome = page.getByRole("link", { name: "Skip to content" });
    await expect(skipHome).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main-content")).toBeFocused();

    // 2. Skip-to-content on /learn
    await page.goto("/learn");
    await journeyReady(page);
    await page.keyboard.press("Tab");
    const skipLearn = page.getByRole("link", { name: "Skip to content" });
    await expect(skipLearn).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main-content")).toBeFocused();

    // 3. Mobile drawer focus trap & Escape focus restoration (390x844)
    await page.setViewportSize(VIEWPORTS.mobile);
    await page.goto("/");
    const menuBtn = page.getByRole("button", { name: "Open navigation menu" });
    await menuBtn.focus();
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("dialog", { name: "Mobile navigation" });
    await expect(dialog).toBeVisible();
    const dismissBtn = dialog.getByRole("button", { name: "Dismiss menu" });
    await expect(dismissBtn).toBeFocused();

    // Shift+Tab from first focusable wraps to the last focusable inside the dialog.
    await page.keyboard.press("Shift+Tab");
    const insideAfterShiftTab = await page.evaluate(() => {
      const sheet = document.getElementById("mobile-nav-sheet");
      return Boolean(sheet && document.activeElement && sheet.contains(document.activeElement));
    });
    expect(insideAfterShiftTab, "Shift+Tab must stay trapped inside mobile drawer").toBe(true);

    // Tab from the last focusable wraps back to the first focusable ("Dismiss menu").
    await page.keyboard.press("Tab");
    await expect(dismissBtn).toBeFocused();

    // Escape closes drawer and restores focus to opener button.
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(menuBtn).toBeFocused();
  });

  test("lesson workspace keyboard flows: SyllabusDrawer, SourcesSheet, overflow/account menus, and ResizableSplitPane", async ({
    page,
    request,
  }) => {
    await resetOfflineLearner(request, BACKEND_URL);
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.goto(LESSON_1_URL);
    await expect(rail(page)).toBeVisible();
    await settled(page);

    // 1. SyllabusDrawer keyboard open & Escape close
    const breadcrumb = shown(page, "lesson-breadcrumb-trigger");
    await breadcrumb.focus();
    await page.keyboard.press("Enter");
    const syllabus = page.getByRole("complementary", { name: "Course syllabus" });
    await expect(syllabus).toBeVisible();
    await expect(syllabus.getByRole("button", { name: "Close syllabus" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(syllabus).toBeHidden();

    // 2. SourcesSheet keyboard open, focus management & Escape focus restoration
    const sourcesTrigger = shown(page, "sources-trigger");
    await sourcesTrigger.focus();
    await page.keyboard.press("Enter");
    const sourcesDrawer = page.locator("#evidence-drawer");
    await expect(sourcesDrawer).toBeVisible();
    await expect(sourcesDrawer.getByRole("button", { name: "Close sources" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(sourcesDrawer).toBeHidden();
    await expect(sourcesTrigger).toBeFocused();

    // 3. Lesson options (•••) menu keyboard roving focus & Escape restoration
    const moreBtn = shown(page, "lesson-more-menu");
    await moreBtn.focus();
    await page.keyboard.press("ArrowDown");
    const moreMenu = page.getByRole("menu", { name: "Lesson options" });
    await expect(moreMenu).toBeVisible();

    const firstMoreItem = moreMenu.getByRole("menuitem", { name: /Ask anything/i });
    const lastMoreItem = moreMenu.getByRole("menuitemcheckbox", { name: /Unlock all lessons/i });
    await expect(firstMoreItem).toBeFocused();
    await page.keyboard.press("End");
    await expect(lastMoreItem).toBeFocused();
    await page.keyboard.press("Home");
    await expect(firstMoreItem).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(moreMenu).toBeHidden();
    await expect(moreBtn).toBeFocused();

    // 4. ResizableSplitPane keyboard resizing (ArrowRight, ArrowLeft, Home, End, Enter, dblclick)
    const separator = page.getByRole("separator", { name: "Resize tutor and visual panes" });
    await expect(separator).toBeVisible();
    await separator.focus();
    await expect(separator).toBeFocused();

    // Normalize to 50 via Enter, then verify exact nudges & bounds.
    await page.keyboard.press("Enter");
    await expect(separator).toHaveAttribute("aria-valuenow", "50");

    await page.keyboard.press("ArrowRight");
    await expect(separator).toHaveAttribute("aria-valuenow", "52");

    await page.keyboard.press("ArrowLeft");
    await expect(separator).toHaveAttribute("aria-valuenow", "50");

    await page.keyboard.press("Home");
    await expect(separator).toHaveAttribute("aria-valuenow", "25");

    await page.keyboard.press("End");
    await expect(separator).toHaveAttribute("aria-valuenow", "75");

    // Double-click resets cleanly back to 50/50.
    await separator.dblclick();
    await expect(separator).toHaveAttribute("aria-valuenow", "50");

    // 5. Signed-in Account menu popover keyboard roving focus & Escape restoration
    await page.goto(`${SIGNED_IN_URL}/learn`);
    await journeyReady(page);
    const avatarBtn = page.getByRole("button", { name: "Account menu" });
    await expect(avatarBtn).toBeVisible();
    await avatarBtn.focus();
    await page.keyboard.press("ArrowDown");
    const accountMenu = page.getByRole("menu", { name: "Account menu" });
    await expect(accountMenu).toBeVisible();
    await page.keyboard.press("End");
    await expect(accountMenu.getByRole("menuitem", { name: /Sign out/i })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(accountMenu).toBeHidden();
    await expect(avatarBtn).toBeFocused();
  });

  test("prefers-reduced-motion: reduce disables Hero Story auto-advance and keeps /learn + lesson workspace clean", async ({
    page,
    request,
  }) => {
    await resetOfflineLearner(request, BACKEND_URL);
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.emulateMedia({ reducedMotion: "reduce" });

    await page.goto("/");
    const story = page.locator('[aria-label="Interactive learning story preview"]');
    await story.scrollIntoViewIfNeeded();
    const tabs = story.getByRole("tablist", { name: "Preview chapters" });
    const chapter1 = tabs.getByRole("tab", { name: /1\. Plain-English Start/i });
    const playbackBtn = story.getByRole("button", {
      name: /Play automatic story preview|Pause automatic story preview/i,
    });

    await expect(chapter1).toHaveAttribute("aria-selected", "true");
    await expect(playbackBtn).toHaveAttribute("data-playback-control", "true");
    await expect(playbackBtn).toHaveAttribute("aria-pressed", "true");
    await expect(playbackBtn.locator('[data-progress-ring="true"]')).toHaveCount(1);

    // Move mouse away and wait past one full 6.5s interval: Hero Story must NOT auto-advance.
    await page.mouse.move(8, 8);
    await page.waitForTimeout(7_000);
    await expect(chapter1).toHaveAttribute("aria-selected", "true");

    // /learn and Lesson 1 run cleanly with zero runtime errors under reduced motion.
    await page.goto("/learn");
    await journeyReady(page);
    await page.goto(LESSON_1_URL);
    await expect(rail(page)).toBeVisible();
    await settled(page);
  });

  test("prefers-reduced-transparency: reduce switches Liquid Glass chrome to opaque fallbacks (backdropFilter === none)", async ({
    page,
    request,
  }) => {
    await resetOfflineLearner(request, BACKEND_URL);
    await page.setViewportSize(VIEWPORTS.desktop);

    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
      });

      // 1. Homepage (/) in Light & Dark modes
      await page.goto("/");
      for (const theme of ["light", "dark"] as const) {
        await switchTheme(page, theme);
        const homeGlass = await page.evaluate(() => {
          const isVisible = (el: HTMLElement) => {
            const s = window.getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
          };
          const header = Array.from(document.querySelectorAll<HTMLElement>("header.lg-glass")).find(
            isVisible,
          );
          const story = Array.from(
            document.querySelectorAll<HTMLElement>(
              '[aria-label="Interactive learning story preview"]',
            ),
          ).find(isVisible);
          const targets = [header, story].filter((el): el is HTMLElement => el !== undefined);
          return targets.map((el) => {
            const style = window.getComputedStyle(el);
            return {
              tag: el.tagName,
              backdropFilter: style.backdropFilter,
              backgroundColor: style.backgroundColor,
              backgroundImage: style.backgroundImage,
            };
          });
        });
        expect(homeGlass.length).toBe(2);
        for (const surface of homeGlass) {
          expect(
            surface.backdropFilter,
            `Expected opaque fallback on / (${theme}) for ${surface.tag}`,
          ).toBe("none");
          expect(surface.backgroundImage).toBe("none");
          // Concrete opaque rgb(...) rather than translucent rgba(..., 0.x)
          expect(surface.backgroundColor).toMatch(/^rgb\(\d+,\s*\d+,\s*\d+\)$/);
        }
      }
      await switchTheme(page, "light");

      // 2. Lesson workspace (/learn/accounting): StudioHeader, floating Composer, SourcesSheet & SyllabusDrawer
      await page.goto(LESSON_1_URL);
      await expect(rail(page)).toBeVisible();
      await settled(page);
      await shown(page, "sources-trigger").click();
      await expect(page.locator("#evidence-drawer")).toBeVisible();

      const studioGlass = await page.evaluate(() => {
        const isVisible = (el: HTMLElement) => {
          const s = window.getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
        };
        const selectors = [
          "header.lg-glass",
          'form[aria-label="Ask a question"].lg-glass',
          "#evidence-drawer.lg-glass-sheet",
          "#evidence-drawer .lg-glass-tile",
        ];
        return selectors.map((sel) => {
          const el = Array.from(document.querySelectorAll<HTMLElement>(sel)).find(isVisible);
          if (!el) {
            return { sel, found: false, backdropFilter: "", backgroundImage: "", backgroundColor: "" };
          }
          const style = window.getComputedStyle(el);
          return {
            sel,
            found: true,
            backdropFilter: style.backdropFilter,
            backgroundImage: style.backgroundImage,
            backgroundColor: style.backgroundColor,
          };
        });
      });

      for (const surface of studioGlass) {
        expect(surface.found, `Missing glass element ${surface.sel}`).toBe(true);
        expect(
          surface.backdropFilter,
          `Expected backdropFilter === "none" on ${surface.sel}`,
        ).toBe("none");
        expect(
          surface.backgroundImage,
          `Expected backgroundImage === "none" on ${surface.sel}`,
        ).toBe("none");
        expect(surface.backgroundColor).toMatch(/^rgb\(\d+,\s*\d+,\s*\d+\)$/);
      }

      await page.keyboard.press("Escape");
      await expect(page.locator("#evidence-drawer")).toBeHidden();

      // 3. SyllabusDrawer (.lg-glass-sheet + nested .lg-glass-tile / .lg-glass-tile-active) in Light & Dark
      for (const theme of ["light", "dark"] as const) {
        await switchTheme(page, theme);
        await shown(page, "lesson-breadcrumb-trigger").click();
        const syllabus = page.getByRole("complementary", { name: "Course syllabus" });
        await expect(syllabus).toBeVisible();

        const syllabusGlass = await page.evaluate(() => {
          const isVisible = (el: HTMLElement) => {
            const s = window.getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
          };
          const drawer = Array.from(
            document.querySelectorAll<HTMLElement>(
              'aside[aria-label="Course syllabus"].lg-glass-sheet',
            ),
          ).find(isVisible);
          const tiles = drawer
            ? Array.from(drawer.querySelectorAll<HTMLElement>(".lg-glass-tile")).filter(isVisible)
            : [];
          const targets = [
            ...(drawer ? [{ label: "SyllabusDrawer.lg-glass-sheet", el: drawer }] : []),
            ...tiles.map((el, index) => ({
              label: el.classList.contains("lg-glass-tile-active")
                ? `SyllabusDrawer .lg-glass-tile-active[${index}]`
                : `SyllabusDrawer .lg-glass-tile[${index}]`,
              el,
            })),
          ];
          return {
            hasDrawer: Boolean(drawer),
            tileCount: tiles.length,
            surfaces: targets.map(({ label, el }) => {
              const style = window.getComputedStyle(el);
              return {
                label,
                backdropFilter: style.backdropFilter,
                backgroundImage: style.backgroundImage,
                backgroundColor: style.backgroundColor,
              };
            }),
          };
        });

        expect(syllabusGlass.hasDrawer, `Missing SyllabusDrawer .lg-glass-sheet (${theme})`).toBe(
          true,
        );
        expect(
          syllabusGlass.tileCount,
          `Expected visible .lg-glass-tile cards inside SyllabusDrawer (${theme})`,
        ).toBeGreaterThan(0);
        for (const surface of syllabusGlass.surfaces) {
          expect(
            surface.backdropFilter,
            `Expected backdropFilter === "none" on ${surface.label} (${theme})`,
          ).toBe("none");
          expect(
            surface.backgroundImage,
            `Expected backgroundImage === "none" on ${surface.label} (${theme})`,
          ).toBe("none");
          expect(
            surface.backgroundColor,
            `Expected opaque rgb(...) backgroundColor on ${surface.label} (${theme})`,
          ).toMatch(/^rgb\(\d+,\s*\d+,\s*\d+\)$/);
        }

        await page.keyboard.press("Escape");
        await expect(syllabus).toBeHidden();
      }
      await switchTheme(page, "light");
    } finally {
      await cdp.send("Emulation.setEmulatedMedia", { features: [] }).catch(() => undefined);
      await cdp.detach().catch(() => undefined);
    }
  });

  test("Hero Story auto-advances without shifting scrollY, pauses off-screen via IntersectionObserver, and yields instantly to interaction", async ({
    page,
  }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");

    const story = page.locator('[aria-label="Interactive learning story preview"]');
    // Jump instantly so html { scroll-behavior: smooth } does not skew scrollY measurements.
    await story.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    // Ensure pointer and focus are outside the showcase so hover/focus do not pause playback.
    await page.mouse.move(8, 8);
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });

    const tabs = story.getByRole("tablist", { name: "Preview chapters" });
    const chapter1 = tabs.getByRole("tab", { name: /1\. Plain-English Start/i });
    const chapter2 = tabs.getByRole("tab", { name: /2\. See Numbers Live/i });
    const pauseBtn = story.getByRole("button", { name: /Pause automatic story preview/i });

    await expect(chapter1).toHaveAttribute("aria-selected", "true");
    await expect(pauseBtn).toHaveAttribute("data-playback-control", "true");
    await expect(pauseBtn).toHaveAttribute("aria-pressed", "false");
    await expect(pauseBtn).toHaveText("");
    await expect(pauseBtn.locator('[data-progress-ring="true"]')).toHaveCount(1);

    // Clicking Pause then Play while leaving pointer & focus on the circular orb must toggle
    // aria-pressed cleanly (true -> false) without trapping or blocking auto-advance.
    await pauseBtn.click();
    const resumeOrb = story.getByRole("button", { name: /Play automatic story preview/i });
    await expect(resumeOrb).toHaveAttribute("aria-pressed", "true");
    await expect(resumeOrb.locator('[data-progress-ring="true"]')).toHaveCount(1);

    await resumeOrb.click();
    await expect(pauseBtn).toHaveAttribute("aria-pressed", "false");
    await expect(pauseBtn).toBeFocused();
    await expect(pauseBtn.locator('[data-progress-ring="true"]')).toHaveCount(1);

    const scrollBefore = await page.evaluate(() => window.scrollY);

    // Wait for natural 6.5s auto-advance from Chapter 1 to Chapter 2 (even with focus & pointer on orb).
    await expect(chapter2).toHaveAttribute("aria-selected", "true", { timeout: 10_000 });

    // Auto-advance must NEVER hijack or shift window.scrollY.
    const scrollAfter = await page.evaluate(() => window.scrollY);
    expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThanOrEqual(1);

    // Scroll showcase off-screen to footer -> IntersectionObserver pauses auto-advance.
    await page.evaluate(() =>
      window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }),
    );
    await page.waitForTimeout(7_200);
    await expect(chapter2).toHaveAttribute("aria-selected", "true");

    // Scroll back into view and interact with slider -> immediate permanent human pause.
    await story.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await story.getByRole("slider", { name: "Annual return" }).fill("10");
    const playBtn = story.getByRole("button", { name: /Play automatic story preview/i });
    await expect(playBtn).toHaveAttribute("aria-pressed", "true");

    // Verify showcase stays yielded on Chapter 2 after moving mouse away.
    await page.mouse.move(8, 8);
    await page.waitForTimeout(1_500);
    await expect(chapter2).toHaveAttribute("aria-selected", "true");
    await expect(playBtn).toHaveAttribute("aria-pressed", "true");
  });
});
