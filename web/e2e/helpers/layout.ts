/**
 * Layout probes shared by the responsive specs: theme switching, the one-row header, and the
 * stacked/two-pane lesson. Every probe measures the live DOM and fails with a labelled report.
 */
import { expect, type E2EFixtures } from "../fixtures";
import { ACCOUNT_MENU_LABEL, APP_HEADER_SELECTOR } from "./chrome";

type Page = E2EFixtures["signedInPage"];

export type Theme = "light" | "dark";

/** Breakpoint where the lesson switches from mobile tabs to side-by-side panes (Tailwind lg). */
export const LESSON_TWO_PANE_MIN_WIDTH = 1024;

const HEADER_MIN_HEIGHT = 48;
const HEADER_MAX_HEIGHT = 56;
/** Scroll distance used to prove the sticky header stays on top of page content. */
const STICKY_SCROLL_PX = 600;

interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export async function expectTheme(page: Page, theme: Theme): Promise<void> {
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", theme);
  if (theme === "dark") await expect(html).toHaveClass(/\bdark\b/);
  else await expect(html).not.toHaveClass(/\bdark\b/);
}

/** Signed-in only: picks Light or Dark from the Account menu's Appearance radios, then closes it. */
export async function chooseThemeFromAccountMenu(page: Page, theme: Theme): Promise<void> {
  await page.getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true }).click();
  const menu = page.getByRole("menu", { name: ACCOUNT_MENU_LABEL });
  await expect(menu).toBeVisible();
  const radio = menu.getByRole("menuitemradio", { name: theme === "dark" ? "Dark" : "Light" });
  await radio.click();
  await expect(radio).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expectTheme(page, theme);
}

/** Waits for web fonts so widths are measured with final glyph metrics. */
export async function fontsSettled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

interface HeaderReport {
  headerCount: number;
  header: Box | null;
  main: Box | null;
  innerWidth: number;
  /** Row items (direct children of the header row) as boxes; one row means they all overlap vertically. */
  rowItems: Array<Box & { name: string }>;
  /** Visible header descendants that poke outside the header or the viewport. */
  outOfBounds: string[];
  /** Sample points over the header whose topmost element is not part of the header. */
  covered: string[];
}

/** Measures the page header at the current scroll position. Runs in the page. */
function measureHeader(headerSelector: string): HeaderReport {
  const describe = (el: Element): string => {
    const id = el.id ? `#${el.id}` : "";
    const testId = el.getAttribute("data-testid");
    const cls = typeof el.className === "string" && el.className.trim()
      ? `.${el.className.trim().split(/\s+/).slice(0, 3).join(".")}`
      : "";
    return `${el.tagName.toLowerCase()}${id}${testId ? `[data-testid=${testId}]` : ""}${cls}`;
  };
  const box = (el: Element): Box => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  };
  const visible = (el: Element): boolean => {
    const r = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && style.visibility !== "hidden" && style.display !== "none";
  };

  const headers = Array.from(document.querySelectorAll(headerSelector)).filter(visible);
  const header = headers[0] ?? null;
  const main = document.getElementById("main-content");
  const innerWidth = window.innerWidth;
  const report: HeaderReport = {
    headerCount: headers.length,
    header: header ? box(header) : null,
    main: main ? box(main) : null,
    innerWidth,
    rowItems: [],
    outOfBounds: [],
    covered: [],
  };
  if (!header) return report;

  const hb = box(header);
  let row = header.firstElementChild;
  // SiteHeader and LoginPage wrap the flex row inside an outer full-width padding div.
  if (row && row.children.length === 1 && row.firstElementChild) {
    row = row.firstElementChild;
  }
  if (row) {
    for (const child of Array.from(row.children)) {
      if (visible(child)) report.rowItems.push({ ...box(child), name: describe(child) });
    }
  }
  for (const el of Array.from(header.querySelectorAll("*"))) {
    if (el.closest("[role=menu], [role=dialog]")) continue;
    if (!visible(el)) continue;
    const b = box(el);
    if (b.top < hb.top - 1 || b.bottom > hb.bottom + 1 || b.left < -1 || b.right > innerWidth + 1) {
      report.outOfBounds.push(`${describe(el)} top=${Math.round(b.top)} bottom=${Math.round(b.bottom)} left=${Math.round(b.left)} right=${Math.round(b.right)}`);
    }
  }
  const xs = [12, innerWidth * 0.25, innerWidth * 0.5, innerWidth * 0.75, innerWidth - 12];
  const ys = [hb.top + 4, (hb.top + hb.bottom) / 2, hb.bottom - 4];
  for (const x of xs) {
    for (const y of ys) {
      const hit = document.elementFromPoint(x, y);
      if (!hit || !header.contains(hit)) {
        report.covered.push(`(${Math.round(x)},${Math.round(y)}) -> ${hit ? describe(hit) : "nothing"}`);
      }
    }
  }
  return report;
}

function checkHeader(report: HeaderReport, label: string, atTop: boolean): void {
  expect(report.headerCount, `${label}: expected exactly one app header`).toBe(1);
  const header = report.header;
  if (!header) throw new Error(`${label}: no app header`);
  const height = header.bottom - header.top;
  expect(height, `${label}: header height ${height}px`).toBeGreaterThanOrEqual(HEADER_MIN_HEIGHT);
  expect(height, `${label}: header height ${height}px`).toBeLessThanOrEqual(HEADER_MAX_HEIGHT);
  expect(Math.abs(header.top), `${label}: header should sit at the top of the viewport`).toBeLessThanOrEqual(1);

  expect(report.rowItems.length, `${label}: header row has no visible items`).toBeGreaterThan(0);
  const lowestTop = Math.max(...report.rowItems.map((item) => item.top));
  const highestBottom = Math.min(...report.rowItems.map((item) => item.bottom));
  expect(
    lowestTop,
    `${label}: header items wrap onto more than one row:\n${report.rowItems
      .map((item) => `${item.name} top=${Math.round(item.top)} bottom=${Math.round(item.bottom)}`)
      .join("\n")}`,
  ).toBeLessThan(highestBottom);
  expect(report.outOfBounds, `${label}: header content spills outside the header`).toEqual([]);
  expect(report.covered, `${label}: something is drawn on top of the header`).toEqual([]);

  if (!atTop) return;
  const main = report.main;
  if (!main) throw new Error(`${label}: no #main-content`);
  expect(
    Math.abs(main.top - header.bottom),
    `${label}: #main-content top=${main.top} should start right under the header bottom=${header.bottom}`,
  ).toBeLessThanOrEqual(1);
}

async function scrollWindowTo(page: Page, top: number): Promise<void> {
  await page.evaluate((y) => window.scrollTo({ top: y, left: 0, behavior: "instant" }), top);
}

/**
 * One header, one row, 48-56px tall, flush with the top; #main-content starts directly below it;
 * nothing paints over it, at the top of the page and after scrolling the page down.
 */
export async function assertHeaderLayout(page: Page, label: string): Promise<void> {
  await scrollWindowTo(page, 0);
  checkHeader(await page.evaluate(measureHeader, APP_HEADER_SELECTOR), `${label} (top of page)`, true);
  await scrollWindowTo(page, STICKY_SCROLL_PX);
  checkHeader(await page.evaluate(measureHeader, APP_HEADER_SELECTOR), `${label} (scrolled)`, false);
  await scrollWindowTo(page, 0);
}

interface LessonReport {
  viewport: { width: number; height: number };
  header: Box;
  chat: Box;
  picture: Box;
  scroller: Box;
  footer: Box;
  composer: Box;
  confused: Box;
  /** Composer parts (text box, Send) whose centre is drawn over by something else. */
  composerCovered: string[];
}

/** Measures the lesson panes and the composer. Scrolls the pane container to `scroll`. Runs in the page. */
function measureLesson(scroll: PaneScroll): LessonReport {
  const need = (selector: string): Element => {
    const el = document.querySelector(selector);
    if (!el) throw new Error(`Lesson layout: missing ${selector}`);
    return el;
  };
  const box = (el: Element): Box => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  };
  const chat = need('section[data-pane="left"]');
  const scroller = chat.parentElement;
  if (!scroller) throw new Error("Lesson layout: panes have no container");
  scroller.scrollTo({ top: scroll === "top" ? 0 : scroller.scrollHeight, behavior: "instant" });
  const composer = need('form[aria-label="Ask a question"]');
  const confused = need('[data-testid="lesson-actions"] button');
  const covered: string[] = [];
  for (const part of [need('form[aria-label="Ask a question"] textarea'), need('form[aria-label="Ask a question"] button[type="submit"]')]) {
    const b = box(part);
    const hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
    if (!hit || !composer.contains(hit)) {
      covered.push(`${part.tagName.toLowerCase()} -> ${hit ? hit.tagName.toLowerCase() : "nothing"}`);
    }
  }
  return {
    viewport: { width: window.innerWidth, height: window.innerHeight },
    header: box(need("header[data-variant]")),
    chat: box(chat),
    picture: box(need('section[data-pane="right"]')),
    scroller: box(scroller),
    footer: box(need('[data-pane="footer"]')),
    composer: box(composer),
    confused: box(confused),
    composerCovered: covered,
  };
}

type PaneScroll = "top" | "bottom";

function lessonReport(page: Page, scroll: PaneScroll): Promise<LessonReport> {
  return page.evaluate(measureLesson, scroll);
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
}

function checkComposer(report: LessonReport, label: string): void {
  const { composer, viewport, header, scroller } = report;
  const at = `${label}: composer ${JSON.stringify(composer)} in viewport ${viewport.width}x${viewport.height}`;
  expect(composer.left, at).toBeGreaterThanOrEqual(-1);
  expect(composer.right, at).toBeLessThanOrEqual(viewport.width + 1);
  expect(composer.top, `${at} is under the header`).toBeGreaterThanOrEqual(header.bottom - 1);
  expect(composer.bottom, `${at} is cut off at the bottom`).toBeLessThanOrEqual(viewport.height + 1);
  expect(composer.bottom, `${at} is cut off by its scroll container`).toBeLessThanOrEqual(scroller.bottom + 1);
  expect(report.composerCovered, `${label}: composer is drawn over`).toEqual([]);
  expect(overlaps(report.confused, composer), `${label}: "I don't get this" overlaps the composer`).toBe(false);
}

/** Below lg the workspace uses Lesson / Visual tabs and keeps the composer whole and on screen. */
async function assertMobileTabbedLesson(page: Page, label: string): Promise<void> {
  await expect(page.getByTestId("split-handle"), `${label}: no splitter below lg`).toBeHidden();
  const tablist = page.getByRole("tablist", { name: "Workspace view" });
  await expect(tablist, `${label}: mobile workspace switcher`).toBeVisible();
  const lessonTab = tablist.getByRole("tab", { name: "Lesson" });
  const visualTab = tablist.getByRole("tab", { name: "Visual" });
  await expect(lessonTab).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('section[data-pane="left"]')).toBeVisible();
  await expect(page.locator('section[data-pane="right"]')).toBeHidden();

  const report = await lessonReport(page, "top");
  expect(report.chat.right - report.chat.left, `${label}: lesson pane uses screen width`).toBeGreaterThanOrEqual(
    report.viewport.width - 32,
  );
  checkComposer(report, `${label} (Lesson tab)`);

  await visualTab.click();
  await expect(visualTab).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('section[data-pane="right"]')).toBeVisible();
  await expect(page.locator('section[data-pane="left"]')).toBeHidden();
  const visualBox = await page.locator('section[data-pane="right"]').boundingBox();
  if (!visualBox) throw new Error(`${label}: visual pane has no layout box`);
  expect(visualBox.width, `${label}: visual pane uses screen width`).toBeGreaterThanOrEqual(
    report.viewport.width - 32,
  );

  // Restore Lesson tab so subsequent assertions see the conversation and composer.
  await lessonTab.click();
  await expect(lessonTab).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('section[data-pane="left"]')).toBeVisible();
}

/** At lg and up the panes sit side by side and the composer floats inside the conversation pane. */
async function assertTwoPaneLesson(page: Page, label: string): Promise<void> {
  await expect(page.getByTestId("split-handle"), `${label}: splitter shown side by side`).toBeVisible();
  const report = await lessonReport(page, "top");
  const { chat, picture, composer } = report;
  expect(picture.left, `${label}: picture should sit right of the conversation`).toBeGreaterThanOrEqual(chat.right - 1);
  expect(Math.abs(picture.top - chat.top), `${label}: panes share a top edge`).toBeLessThanOrEqual(1);
  expect(composer.left, `${label}: composer inside the conversation pane`).toBeGreaterThanOrEqual(chat.left - 1);
  expect(composer.right, `${label}: composer inside the conversation pane`).toBeLessThanOrEqual(chat.right + 1);
  expect(overlaps(composer, picture), `${label}: composer overlaps the picture pane`).toBe(false);
  checkComposer(report, label);
}

/** Lesson pane layout for the current viewport width. */
export async function assertLessonLayout(page: Page, label: string): Promise<void> {
  const width = page.viewportSize()?.width;
  if (width === undefined) throw new Error(`${label}: page has no fixed viewport`);
  if (width >= LESSON_TWO_PANE_MIN_WIDTH) await assertTwoPaneLesson(page, label);
  else await assertMobileTabbedLesson(page, label);
}
