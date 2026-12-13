import type { Page } from "@playwright/test";
import {
  assertSingleRowChrome,
  assertViewportFit,
  BACKEND_URL,
  closeLessonSteps,
  expect,
  journeyReady,
  LESSON_1,
  LESSON_1_URL,
  lessonWorkspaceReady,
  openLessonSteps,
  resetOfflineLearner,
  seen,
  settled,
  shown,
  SIGNED_IN_URL,
  test,
  VIEWPORTS,
} from "./fixtures";

// Zero-Jargon Guardrail & Apple-Quiet Signed-In Chrome E2E Suite:
// 1. Asserts ZERO banned internal/engineering jargon across /, /curriculum, /how-it-works, /login,
//    /learn, and /learn/accounting (post-welcome, open LessonStepPopover, open SyllabusDrawer,
//    post-still_confused, and inside SourcesSheet).
// 2. Asserts quiet single-row StudioHeader invariants (<= 4 signed-out / <= 3 signed-in visible
//    header buttons, no 40/60 split presets, no New Session top button, no dead Filters button in
//    Lesson Flow, no UsageChip telemetry, single "Simpler visual" trigger).
// 3. Exercises the second offline-mock-user Next.js server (`PLAYWRIGHT_SIGNED_IN_URL`, port 3001)
//    across Desktop (1440x900), Tablet (768x1024), and Mobile (390x844) proving:
//    - Top bar displays ONLY a quiet circular avatar button (36px on marketing header, 30px on
//      studio/journey headers; zero email text, zero inline Sign out, zero standalone ThemeToggle).
//    - Mobile marketing drawer exposes compact quiet identity row + Appearance Light/Dark switcher.
//    - Clicking the avatar opens the .lg-glass-popover Account menu with profile, inline Light/Dark
//      radio controls, contextual items, and POST Sign out form, closing cleanly on Escape.
//    - Visiting /login while signed in returns 307 redirect to /learn (while /login?error= stays).

const BANNED_JARGON_PATTERNS: ReadonlyArray<{ name: string; regex: RegExp }> = [
  { name: "PATIENT TUTOR", regex: /PATIENT TUTOR/i },
  { name: "RAG Tutor", regex: /RAG Tutor/i },
  { name: "Pydantic AI", regex: /Pydantic AI/i },
  { name: "A2UI", regex: /\bA2UI\b/ },
  { name: "17 live widgets", regex: /17 live widgets/i },
  { name: "Grounded Chunks", regex: /Grounded Chunks/i },
  { name: "Manifest PNG", regex: /Manifest PNG/i },
  { name: "WACC Engine", regex: /WACC Engine/i },
  { name: "PedagogyHooksCapability", regex: /PedagogyHooksCapability/ },
  { name: "AdaptiveConfusionCapability", regex: /AdaptiveConfusionCapability/ },
  { name: "GroundingGuardrailCapability", regex: /GroundingGuardrailCapability/ },
  { name: "bge-reranker", regex: /bge-reranker/i },
  { name: "40/60 split preset", regex: /\b40\/60\b/ },
  { name: "Split 48%", regex: /Split 48%/i },
  { name: "WorkOS AuthKit", regex: /WorkOS AuthKit/i },
  { name: "WORKOS_* env var", regex: /WORKOS_[A-Z_]+/ },
  { name: "USD cost telemetry", regex: /\$\d+\.\d{4}/ },
  { name: "Enter to send helper", regex: /Enter to send/i },
  { name: "ACC-101 code", regex: /\bACC-101\b/ },
  { name: "VAL-301 code", regex: /\bVAL-301\b/ },
  { name: "CF-201 code", regex: /\bCF-201\b/ },
  { name: "CLC-501 code", regex: /\bCLC-501\b/ },
];

async function assertZeroJargon(page: Page, routeLabel: string) {
  const text = await page.evaluate(() => document.body.innerText);
  const violations: string[] = [];
  for (const { name, regex } of BANNED_JARGON_PATTERNS) {
    const match = regex.exec(text);
    if (match) {
      const start = Math.max(0, match.index - 24);
      const end = Math.min(text.length, match.index + match[0].length + 24);
      const snippet = text.slice(start, end).replace(/\s+/g, " ");
      violations.push(`${name}: "...${snippet}..."`);
    }
  }
  expect(
    violations,
    `Banned engineering jargon found on ${routeLabel}:\n${violations.join("\n")}`,
  ).toEqual([]);
}

/**
 * Enforces StudioHeader's quiet-chrome control cap in Lesson Flow:
 * - Visible `<button>` controls inside the bar: `<= 4` signed-out, `<= 3` signed-in
 *   (breadcrumb, step popover trigger, plus ThemeToggle + More OR single Account avatar).
 * - Total visible interactive controls (`a, button` incl. Back to lessons link): `<= 5` signed-out, `<= 4` signed-in.
 */
async function assertStudioHeaderControlCap(
  page: Page,
  authState: "signed-out" | "signed-in",
  label: string,
) {
  const counts = await page.evaluate(() => {
    const header = Array.from(document.querySelectorAll<HTMLElement>("header.lg-glass-bar")).find(
      (el) => {
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          rect.width > 0 &&
          rect.height > 0
        );
      },
    );
    if (!header) return null;
    const controls = Array.from(header.querySelectorAll<HTMLElement>("a, button")).filter((el) => {
      if (
        el.closest(
          '[role="menu"], [role="dialog"], [role="alertdialog"], .lg-glass-popover, .lg-glass-sheet',
        )
      ) {
        return false;
      }
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return (
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        rect.width > 2 &&
        rect.height > 2
      );
    });
    return {
      total: controls.length,
      buttons: controls.filter((el) => el.tagName === "BUTTON").length,
      names: controls.map(
        (el) => el.getAttribute("aria-label") || (el.textContent ?? "").trim().slice(0, 32),
      ),
    };
  });

  expect(counts, `Missing visible StudioHeader on ${label}`).not.toBeNull();
  const maxButtons = authState === "signed-in" ? 3 : 4;
  const maxTotal = maxButtons + 1;
  expect(
    counts!.buttons,
    `StudioHeader exceeded ${authState} button cap (${counts!.buttons} > ${maxButtons}) on ${label}: ${counts!.names.join(", ")}`,
  ).toBeLessThanOrEqual(maxButtons);
  expect(
    counts!.total,
    `StudioHeader exceeded ${authState} total control cap (${counts!.total} > ${maxTotal}) on ${label}: ${counts!.names.join(", ")}`,
  ).toBeLessThanOrEqual(maxTotal);
}

test.describe("Zero-jargon guardrail across all learner-facing routes", () => {
  test.beforeAll(async ({ request }) => {
    await resetOfflineLearner(request);
  });

  test("public routes, /curriculum, /login, and /learn contain zero banned engineering jargon", async ({
    page,
  }) => {
    // 1. Homepage (/) + interactive chapters + Honesty Demo
    await page.goto("/");
    await assertZeroJargon(page, "/ (initial)");

    const story = page.locator('[aria-label="Interactive learning story preview"]');
    const tabs = story.getByRole("tablist", { name: "Preview chapters" });
    for (const label of ["Live Models", "Simpler View", "Exam Check"] as const) {
      await tabs.getByRole("tab", { name: label }).click();
      await assertZeroJargon(page, `/ (Hero ${label})`);
    }
    await page.getByRole("button", { name: /Should I buy Nvidia before earnings/i }).click();
    await assertZeroJargon(page, "/ (Honesty Demo refusal)");

    // 2. /curriculum (initial + expanded lesson topics)
    await page.goto("/curriculum");
    await assertZeroJargon(page, "/curriculum (initial)");
    await page
      .getByTestId(`syllabus-lesson-${LESSON_1}`)
      .getByRole("button", { name: /Preview \d+ topics/i })
      .click();
    await assertZeroJargon(page, "/curriculum (expanded)");

    // 3. /how-it-works
    await page.goto("/how-it-works");
    await assertZeroJargon(page, "/how-it-works");

    // 4. /login (default and error banner state)
    await page.goto("/login");
    await assertZeroJargon(page, "/login");
    await page.goto("/login?error=auth_unconfigured");
    await assertZeroJargon(page, "/login?error=auth_unconfigured");

    // 5. /learn Journey map
    await page.goto("/learn");
    await journeyReady(page);
    await assertZeroJargon(page, "/learn");
  });

  test("lesson workspace, LessonStepPopover, SyllabusDrawer, still_confused & SourcesSheet stay jargon-free and quiet", async ({
    page,
    request,
  }) => {
    await resetOfflineLearner(request);
    await page.goto(LESSON_1_URL);
    await lessonWorkspaceReady(page);
    await assertSingleRowChrome(page, "Lesson 1 quiet chrome");
    await settled(page);

    // Quiet-chrome structural assertions & signed-out control cap in Lesson Flow.
    await assertStudioHeaderControlCap(page, "signed-out", "Lesson 1 (desktop signed-out)");
    await expect(page.getByRole("button", { name: /40\/60|50\/50|60\/40/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "New Session" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Filters/i })).toHaveCount(0);
    await expect(page.locator('[aria-label="Token usage"]')).toHaveCount(0);
    await expect(shown(page, "lesson-objective")).toHaveCount(0);
    await expect(shown(page, "still-confused-btn")).toHaveCount(1);
    await expect(shown(page, "still-confused-btn")).toHaveText("I don't understand");

    await assertZeroJargon(page, "/learn/accounting (after auto-welcome)");

    // Open LessonStepPopover -> verify zero banned jargon inside the step list.
    await openLessonSteps(page);
    await assertZeroJargon(page, "/learn/accounting (with LessonStepPopover open)");
    await closeLessonSteps(page);

    // Open SyllabusDrawer -> verify zero banned jargon inside expanded lesson + course syllabus.
    await shown(page, "lesson-breadcrumb-trigger").click();
    const syllabus = page.getByRole("complementary", { name: "Course syllabus" });
    await expect(syllabus).toBeVisible();
    await assertZeroJargon(page, "/learn/accounting (with SyllabusDrawer open)");
    await page.keyboard.press("Escape");
    await expect(syllabus).toBeHidden();

    // Trigger "I don't understand" -> check ConceptBreakdownMap then FormulaBreakdownCard + badge.
    await shown(page, "still-confused-btn").click();
    await expect(seen(page, '[data-widget="ConceptBreakdownMap"]')).toBeVisible();
    await settled(page);
    await expect(shown(page, "still-confused-btn")).toHaveCount(1);
    await assertZeroJargon(page, "/learn/accounting (after still_confused #1)");

    await shown(page, "still-confused-btn").click();
    await expect(seen(page, '[data-widget="FormulaBreakdownCard"]')).toBeVisible();
    await settled(page);
    await expect(shown(page, "still-confused-btn")).toHaveCount(1);
    await assertZeroJargon(page, "/learn/accounting (after still_confused #2)");

    // Open quiet SourcesSheet -> verify zero jargon and zero raw chunkId/videoId strings.
    await shown(page, "sources-trigger").click();
    const drawer = page.locator("#evidence-drawer");
    await expect(drawer).toBeVisible();
    await assertZeroJargon(page, "/learn/accounting (with SourcesSheet open)");

    const drawerText = await drawer.innerText();
    expect(drawerText).not.toMatch(/\bchunkId\b|\bvideoId\b|#\d{4}\b/i);
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
  });
});

test.describe("Apple-quiet signed-in chrome & /login redirect (RAGBOT_OFFLINE_MOCK_USER=1)", () => {
  test.beforeAll(async ({ request }) => {
    await resetOfflineLearner(request, BACKEND_URL);
  });

  test("signed-in top bar shows ONLY quiet circular avatar across Desktop, Tablet & Mobile with zero email, Sign out, or standalone ThemeToggle", async ({
    page,
  }) => {
    const routes = [
      { path: "/", name: "Home", hasMobileHeaderAvatar: false, expectedAvatarPx: 36 },
      { path: "/learn", name: "Journey", hasMobileHeaderAvatar: true, expectedAvatarPx: 30 },
      { path: LESSON_1_URL, name: "Lesson 1", hasMobileHeaderAvatar: true, expectedAvatarPx: 30 },
    ] as const;

    for (const [viewportName, viewport] of Object.entries(VIEWPORTS) as Array<
      [keyof typeof VIEWPORTS, (typeof VIEWPORTS)[keyof typeof VIEWPORTS]]
    >) {
      await page.setViewportSize(viewport);

      for (const route of routes) {
        await page.goto(`${SIGNED_IN_URL}${route.path}`);
        if (route.path === "/learn") {
          await journeyReady(page);
        } else if (route.path === LESSON_1_URL) {
          await lessonWorkspaceReady(page);
          await assertSingleRowChrome(page, `Signed-in Lesson 1 (${viewportName})`);
          await settled(page);
          await assertStudioHeaderControlCap(
            page,
            "signed-in",
            `Signed-in Lesson 1 (${viewportName})`,
          );
        }

        const header = page.locator("header:visible").first();
        await expect(header).toBeVisible();

        const expectAvatarInHeader =
          viewportName !== "mobile" || route.hasMobileHeaderAvatar;

        if (expectAvatarInHeader) {
          const avatarBtn = header.getByRole("button", { name: "Account menu" });
          await expect(avatarBtn).toBeVisible();
          await expect(avatarBtn).toHaveText("A");

          // Verify exact circular avatar dimensions (36px on marketing header, 30px on studio/journey).
          const box = await avatarBtn.boundingBox();
          expect(box).not.toBeNull();
          expect(Math.round(box!.width)).toBeGreaterThanOrEqual(route.expectedAvatarPx - 1);
          expect(Math.round(box!.width)).toBeLessThanOrEqual(route.expectedAvatarPx + 1);
          expect(Math.round(box!.height)).toBeGreaterThanOrEqual(route.expectedAvatarPx - 1);
          expect(Math.round(box!.height)).toBeLessThanOrEqual(route.expectedAvatarPx + 1);
        } else {
          // On marketing mobile (< md 768px), wait for signed-in auth hydration to hide ThemeToggle.
          await expect(
            header.getByRole("button", { name: /Dark mode|Light mode/i }),
          ).toHaveCount(0);
        }

        // Strict quiet-chrome assertions on visible header:
        const headerText = await header.innerText();
        expect(headerText, `Header leaked email on ${route.name} (${viewportName})`).not.toContain(
          "alex@example.com",
        );
        expect(
          headerText,
          `Header leaked inline Sign out on ${route.name} (${viewportName})`,
        ).not.toMatch(/Sign out/i);
        await expect(
          header.getByRole("button", { name: /Sign out/i }),
        ).toHaveCount(0);
        await expect(
          header.getByRole("button", { name: /Dark mode|Light mode/i }),
        ).toHaveCount(0);

        await assertViewportFit(page, {
          label: `Signed-in ${route.name} (${viewportName})`,
        });

        // On mobile marketing header, verify mobile drawer shows compact quiet row + Appearance Light/Dark switcher.
        if (!expectAvatarInHeader) {
          await header.getByRole("button", { name: "Open navigation menu" }).click();
          const dialog = page.getByRole("dialog", { name: "Mobile navigation" });
          await expect(dialog).toBeVisible();
          await expect(dialog).toContainText("Alex Learner");
          await expect(dialog.getByRole("button", { name: "Sign out" })).toBeVisible();
          expect(await dialog.innerText()).not.toContain("alex@example.com");

          const appearance = dialog.getByRole("group", { name: "Appearance" });
          await expect(appearance).toBeVisible();
          const darkBtn = appearance.getByRole("button", { name: "Dark" });
          const lightBtn = appearance.getByRole("button", { name: "Light" });
          await darkBtn.click();
          await expect(darkBtn).toHaveAttribute("aria-pressed", "true");
          await expect(page.locator("html")).toHaveClass(/\bdark\b/);
          await lightBtn.click();
          await expect(lightBtn).toHaveAttribute("aria-pressed", "true");
          await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);

          await page.keyboard.press("Escape");
          await expect(dialog).toBeHidden();
        }
      }
    }
  });

  test("Account menu .lg-glass-popover shows profile, toggles Light/Dark inline, shows contextual actions & POST Sign out, and closes on Escape", async ({
    page,
  }) => {
    await page.setViewportSize(VIEWPORTS.desktop);

    // 1. Check popover on Homepage (/)
    await page.goto(`${SIGNED_IN_URL}/`);
    const avatarBtn = page.getByRole("button", { name: "Account menu" });
    await expect(avatarBtn).toBeVisible();
    await avatarBtn.click();

    const menu = page.getByRole("menu", { name: "Account menu" });
    await expect(menu).toBeVisible();
    await expect(menu).toHaveClass(/\blg-glass-popover\b/);
    await expect(menu).toContainText("Alex Learner");
    await expect(menu).toContainText("alex@example.com");
    await expect(menu.getByRole("menuitem", { name: /Go to Lessons/i })).toBeVisible();

    // Toggle appearance via inline Light/Dark menuitemradio controls.
    const darkRadio = menu.getByRole("menuitemradio", { name: "Dark" });
    const lightRadio = menu.getByRole("menuitemradio", { name: "Light" });
    await darkRadio.click();
    await expect(darkRadio).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);

    await lightRadio.click();
    await expect(lightRadio).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);

    // Verify POST Sign out form button exists inside the popover.
    const signOutBtn = menu.locator('form button[type="submit"][role="menuitem"]');
    await expect(signOutBtn).toBeVisible();
    await expect(signOutBtn).toHaveText(/Sign out/i);

    // Escape closes popover and restores focus to the avatar trigger.
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(avatarBtn).toBeFocused();

    // 2. Check contextual lesson actions inside Account menu on /learn/accounting
    await page.goto(`${SIGNED_IN_URL}${LESSON_1_URL}`);
    await lessonWorkspaceReady(page);
    await assertSingleRowChrome(page, "Signed-in Lesson 1 Account menu");
    await settled(page);

    const studioAvatar = page.getByRole("button", { name: "Account menu" });
    await expect(studioAvatar).toBeVisible();
    await studioAvatar.click();

    const studioMenu = page.getByRole("menu", { name: "Account menu" });
    await expect(studioMenu).toBeVisible();
    await expect(studioMenu).toHaveClass(/\blg-glass-popover\b/);
    await expect(studioMenu.getByRole("menuitem", { name: /Ask anything \(Open Q&A\)/i })).toBeVisible();
    await expect(studioMenu.getByRole("menuitem", { name: /Restart lesson/i })).toBeVisible();
    await expect(studioMenu.getByRole("menuitemcheckbox", { name: /Unlock all lessons/i })).toBeVisible();
    await expect(studioMenu.getByRole("menuitem", { name: /Sign out/i })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(studioMenu).toBeHidden();
    await expect(studioAvatar).toBeFocused();
  });

  test("visiting /login while signed in returns 307 redirect to /learn, while /login?error=auth_failed stays on /login", async ({
    page,
    request,
  }) => {
    const redirectRes = await request.get(`${SIGNED_IN_URL}/login`, { maxRedirects: 0 });
    expect(redirectRes.status()).toBe(307);
    expect(redirectRes.headers()["location"] ?? "").toMatch(/\/learn$/);

    const customReturnRes = await request.get(
      `${SIGNED_IN_URL}/login?returnTo=%2Flearn%2Faccounting`,
      { maxRedirects: 0 },
    );
    expect(customReturnRes.status()).toBe(307);
    expect(customReturnRes.headers()["location"] ?? "").toMatch(/\/learn\/accounting$/);

    // Browser navigation follows 307 straight into /learn without flashing a re-login screen.
    await page.goto(`${SIGNED_IN_URL}/login`);
    await expect(page).toHaveURL(new RegExp(`^${SIGNED_IN_URL}/learn$`));
    await journeyReady(page);

    // Explicit ?error=auth_failed stays on /login cleanly.
    await page.goto(`${SIGNED_IN_URL}/login?error=auth_failed`);
    await expect(page).toHaveURL(new RegExp(`^${SIGNED_IN_URL}/login\\?error=auth_failed$`));
    await expect(
      page.getByRole("heading", { level: 1, name: /Sign in to Diversified/i }),
    ).toBeVisible();
  });
});
