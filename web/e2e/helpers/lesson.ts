/**
 * Lesson-page helpers shared by the two-pane and a11y specs: authored beats read from content/,
 * opening a lesson, passing a step's check, CDP media emulation, and glass-surface probes.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import {
  expect,
  lessonPath,
  orderedLessons,
  URLS,
  type ContentLesson,
  type E2EFixtures,
} from "../fixtures";
import { CONTENT_DIR } from "../support/content";
import { ACCOUNT_MENU_LABEL } from "./chrome";

type Page = E2EFixtures["signedInPage"];
type Locator = ReturnType<Page["locator"]>;

export interface ContentBeat {
  beatId: string;
  widgets: string[];
  expectedIdea: string | null;
  pedagogyVersion: "v1_beats" | "v2_ladder";
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function toBeat(raw: unknown): ContentBeat {
  if (!isRecord(raw) || typeof raw.beat_id !== "string") {
    throw new Error(`Unexpected beat shape: ${JSON.stringify(raw)?.slice(0, 120)}`);
  }
  const widgets = asArray(raw.widgets)
    .map((mount) => (isRecord(mount) && typeof mount.widget === "string" ? mount.widget : null))
    .filter((name): name is string => name !== null);
  const check = isRecord(raw.check) ? raw.check : null;
  const idea = check && typeof check.expected_idea === "string" ? check.expected_idea : null;
  return { beatId: raw.beat_id, widgets, expectedIdea: idea, pedagogyVersion: "v1_beats" };
}

function toRungBeat(sessionId: string, raw: unknown): ContentBeat {
  if (!isRecord(raw) || typeof raw.rung !== "number") {
    throw new Error(`Unexpected rung shape for ${sessionId}: ${JSON.stringify(raw)?.slice(0, 120)}`);
  }
  const slug = sessionId.replace(/^session\./, "");
  return {
    beatId: `beat.${slug}.rung_${raw.rung}`,
    widgets: [],
    expectedIdea: null,
    pedagogyVersion: "v2_ladder",
  };
}

let beatsCache: Map<string, ContentBeat[]> | null = null;

function allBeats(): Map<string, ContentBeat[]> {
  if (beatsCache) return beatsCache;
  const map = new Map<string, ContentBeat[]>();
  const dir = path.join(CONTENT_DIR, "sessions");
  for (const name of readdirSync(dir).filter((entry) => entry.endsWith(".json"))) {
    const parsed: unknown = JSON.parse(readFileSync(path.join(dir, name), "utf8"));
    for (const moduleEntry of asArray(isRecord(parsed) ? parsed.modules : null)) {
      for (const bundle of asArray(isRecord(moduleEntry) ? moduleEntry.sessions : null)) {
        if (!isRecord(bundle) || !isRecord(bundle.session) || !isRecord(bundle.lesson)) continue;
        const id = bundle.session.session_id;
        if (typeof id !== "string") continue;
        const rawBeats = asArray(bundle.lesson.beats);
        const rawRungs = asArray(bundle.lesson.rungs);
        if (bundle.lesson.pedagogy_version === "v2_ladder" && rawBeats.length === 0 && rawRungs.length > 0) {
          const orderedRungs = [...rawRungs].sort((a, b) => {
            const ra = isRecord(a) && typeof a.rung === "number" ? a.rung : 0;
            const rb = isRecord(b) && typeof b.rung === "number" ? b.rung : 0;
            return ra - rb;
          });
          map.set(id, orderedRungs.map((rung) => toRungBeat(id, rung)));
        } else {
          map.set(id, rawBeats.map(toBeat));
        }
      }
    }
  }
  beatsCache = map;
  return map;
}

/** The authored steps (beats or v2_ladder rungs) of one lesson, in order. */
export function lessonBeats(sessionId: string): ContentBeat[] {
  const beats = allBeats().get(sessionId);
  if (!beats || beats.length === 0) throw new Error(`No authored beats for ${sessionId}`);
  return beats;
}

/** True when `sessionId` is authored as a v2_ladder session (e.g. Class 1). */
export function isV2LadderSession(sessionId: string): boolean {
  return lessonBeats(sessionId)[0]?.pedagogyVersion === "v2_ladder";
}

/** First v1_beats lesson in learner order that opens with an authored check (e.g. Class 2 preview). */
export function firstV1Lesson(): ContentLesson {
  const found = orderedLessons().find((lesson) => {
    const firstStep = allBeats().get(lesson.sessionId)?.[0];
    return firstStep?.pedagogyVersion === "v1_beats" && firstStep.expectedIdea !== null;
  });
  if (!found) throw new Error("Content needs at least one v1_beats lesson with a step-1 check.");
  return found;
}

/** First lesson in learner order whose step `stepIndex` (0-based) mounts `widget`. */
export function lessonWithWidgetOnStep(widget: string, stepIndex: number): ContentLesson {
  const found = orderedLessons().find((lesson) =>
    (allBeats().get(lesson.sessionId)?.[stepIndex]?.widgets ?? []).includes(widget),
  );
  if (!found) throw new Error(`No lesson mounts ${widget} on step ${stepIndex + 1}`);
  return found;
}

/** The first two lessons of track 1 (the second opens only after the first). */
export function firstTwoLessons(): [ContentLesson, ContentLesson] {
  const [first, second] = orderedLessons();
  if (!first || !second || first.trackId !== second.trackId) {
    throw new Error("Content needs two lessons in the first class.");
  }
  return [first, second];
}

/** Signed-in only: opens every lesson for this learner through the BFF. */
export async function unlockAll(page: Page): Promise<void> {
  const res = await page.request.put(`${URLS.signedIn}/api/bff/api/curriculum/preferences`, {
    data: { unlock_all: true },
  });
  expect(res.status(), "unlock_all preference").toBe(200);
}

export function stepPill(page: Page): Locator {
  return page.getByTestId("step-pill");
}

export function composerInput(page: Page): Locator {
  return page.getByRole("textbox", { name: "Ask a question" });
}

export function sendButton(page: Page): Locator {
  return page.getByRole("button", { name: "Send", exact: true });
}

/** Opens a lesson and waits for the tutor's first message and the step pill. */
export async function openLesson(page: Page, sessionId: string): Promise<void> {
  await page.goto(lessonPath(sessionId));
  await expect(page.getByTestId("tutor-message").first()).toBeVisible();
  await expect(stepPill(page)).toHaveText(new RegExp(`Step \\d+ of ${lessonBeats(sessionId).length}`));
}

/** Advances step `stepIndex` to `stepIndex + 1` (passes the check first on v1_beats). */
export async function passStepAndContinue(
  page: Page,
  sessionId: string,
  stepIndex: number,
): Promise<void> {
  const beats = lessonBeats(sessionId);
  const current = beats[stepIndex];
  if (!current) throw new Error(`${sessionId} has no step ${stepIndex + 1}`);
  if (current.pedagogyVersion !== "v2_ladder") {
    const idea = current.expectedIdea;
    if (!idea) throw new Error(`${sessionId} step ${stepIndex + 1} has no check to pass`);
    const card = page.getByTestId("check-card");
    await card.getByRole("textbox", { name: "Your answer" }).fill(idea);
    await card.getByRole("button", { name: "Check", exact: true }).click();
  }
  const next = page.getByTestId("continue-button");
  await expect(next).toBeEnabled();
  await next.click();
  await expect(stepPill(page)).toHaveText(
    new RegExp(`Step ${stepIndex + 2} of ${beats.length}`),
  );
}

/** Opens the step popover from its pill and returns it. */
export async function openStepPopover(page: Page): Promise<Locator> {
  await stepPill(page).click();
  const popover = page.getByTestId("step-popover");
  await expect(popover).toBeVisible();
  return popover;
}

/** Opens the Account menu from its trigger and returns it. */
export async function openAccountMenu(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true }).click();
  const menu = page.getByRole("menu", { name: ACCOUNT_MENU_LABEL });
  await expect(menu).toBeVisible();
  return menu;
}

/** Opens the first term chip's concept sheet and returns [chip, sheet]. */
export async function openConceptSheet(page: Page): Promise<[Locator, Locator]> {
  const chip = page.getByTestId("term-chip").filter({ visible: true }).first();
  await chip.click();
  const sheet = page.getByTestId("concept-sheet");
  await expect(sheet).toBeVisible();
  return [chip, sheet];
}

export interface MediaFeature {
  name:
    | "prefers-color-scheme"
    | "prefers-contrast"
    | "prefers-reduced-motion"
    | "prefers-reduced-transparency";
  value: string;
}

/**
 * Emulates media features through the Chrome DevTools Protocol (Playwright has no option for
 * prefers-reduced-transparency). Pass every feature the test needs in one call: a later
 * page.emulateMedia() call would replace them. Call before page.goto().
 */
export async function emulateMediaFeatures(page: Page, features: MediaFeature[]): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia", { features });
}

/** Asserts the page really sees each emulated media feature. */
export async function expectMediaMatches(page: Page, features: MediaFeature[]): Promise<void> {
  for (const feature of features) {
    const query = `(${feature.name}: ${feature.value})`;
    expect(await page.evaluate((q) => window.matchMedia(q).matches, query), query).toBe(true);
  }
}

export interface GlassReport {
  backdropFilter: string;
  /** Alpha of the computed background-color, 0..1. */
  backgroundAlpha: number;
  beforeDisplay: string;
  beforeContent: string;
  borderTopWidth: number;
  borderTopStyle: string;
}

/** Computed glass styles of one element (backdrop, background opacity, ::before rim, border). */
export async function readGlass(locator: Locator): Promise<GlassReport> {
  return locator.evaluate((el) => {
    const style = window.getComputedStyle(el);
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("2d canvas unavailable");
    ctx.fillStyle = "rgba(0, 0, 0, 0)";
    ctx.fillStyle = style.backgroundColor;
    ctx.fillRect(0, 0, 1, 1);
    const before = window.getComputedStyle(el, "::before");
    return {
      backdropFilter:
        style.getPropertyValue("backdrop-filter") ||
        style.getPropertyValue("-webkit-backdrop-filter"),
      backgroundAlpha: ctx.getImageData(0, 0, 1, 1).data[3] / 255,
      beforeDisplay: before.display,
      beforeContent: before.content,
      borderTopWidth: Number.parseFloat(style.borderTopWidth) || 0,
      borderTopStyle: style.borderTopStyle,
    };
  });
}

/** Asserts the surface really renders Liquid Glass: blurred, saturated backdrop and a rim. */
export async function expectGlass(locator: Locator, label: string): Promise<void> {
  await expect(locator, label).toBeVisible();
  const glass = await readGlass(locator);
  expect(glass.backdropFilter, `${label}: backdrop-filter`).toMatch(/blur\(\s*[1-9][\d.]*px\)/);
  expect(glass.backdropFilter, `${label}: backdrop-filter`).toMatch(/saturate\(\s*[\d.]+/);
  expect(glass.backgroundAlpha, `${label}: translucent fill`).toBeLessThan(1);
  expect(glass.beforeDisplay, `${label}: ::before rim`).not.toBe("none");
  expect(glass.beforeContent, `${label}: ::before rim`).not.toBe("none");
}

/** Asserts the surface fell back to a solid panel (no backdrop blur, opaque background). */
export async function expectSolidFallback(
  locator: Locator,
  label: string,
  opts: { border?: boolean } = {},
): Promise<void> {
  await expect(locator, label).toBeVisible();
  const glass = await readGlass(locator);
  expect(glass.backdropFilter, `${label}: backdrop-filter`).toBe("none");
  expect(glass.backgroundAlpha, `${label}: background opacity`).toBeGreaterThanOrEqual(0.99);
  expect(glass.beforeDisplay, `${label}: ::before rim`).toBe("none");
  if (opts.border) {
    expect(glass.borderTopWidth, `${label}: border width`).toBeGreaterThanOrEqual(1);
    expect(glass.borderTopStyle, `${label}: border style`).toBe("solid");
  }
}

/** The layout box of a test id; throws when it has none. */
export async function boxOf(page: Page, testId: string) {
  const box = await page.getByTestId(testId).boundingBox();
  if (!box) throw new Error(`${testId} has no layout box`);
  return box;
}

/** The split handle's current ratio (aria-valuenow). */
export async function splitRatio(page: Page): Promise<number> {
  return Number(await page.getByTestId("split-handle").getAttribute("aria-valuenow"));
}

/** The split ratio must never be shown as text, title, tooltip or value text. */
export async function expectNoRatioText(page: Page, ratio: number): Promise<void> {
  const handle = page.getByTestId("split-handle");
  await expect(handle).not.toHaveAttribute("title", /.*/);
  await expect(handle).not.toHaveAttribute("aria-valuetext", /.*/);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  const leaks = await page.evaluate((value) => {
    const other = 100 - value;
    const patterns = [`${value}%`, `${value} %`, `${other}%`, `${value}/${other}`, `${value}:${other}`];
    const text = document.body.innerText;
    const found = patterns.filter((p) => text.includes(p));
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const t = node.textContent?.trim() ?? "";
      if (t === String(value) || t === String(other)) found.push(`text node "${t}"`);
    }
    return found;
  }, ratio);
  expect(leaks, `split ratio ${ratio} leaked into the page`).toEqual([]);
}
