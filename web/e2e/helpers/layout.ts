/**
 * Layout probes shared by the responsive specs: theme switching, the one-row header, and the
 * stacked or side-by-side lesson. Every probe measures the live DOM and fails with a labelled report.
 */
import { PLAYER } from "../../src/copy/player";
import { expect, type E2EFixtures } from "../fixtures";
import { ACCOUNT_MENU_LABEL, APP_HEADER_SELECTOR } from "./chrome";

type Page = E2EFixtures["signedInPage"];
type Locator = ReturnType<Page["locator"]>;

export type Theme = "light" | "dark";

/** From this width on, a lesson's picture and its words sit side by side (player.css). */
const LESSON_SIDE_BY_SIDE = 900;

const HEADER_MIN_HEIGHT = 48;
const HEADER_MAX_HEIGHT = 58;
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
  // The public and lesson headers are the row themselves; the older ones wrap it.
  const row = getComputedStyle(header).display === "grid" ? header : header.firstElementChild;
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
 * One header, one row, 48-58px tall, flush with the top; #main-content starts directly below it;
 * nothing paints over it, at the top of the page and after scrolling the page down.
 */
export async function assertHeaderLayout(page: Page, label: string): Promise<void> {
  await scrollWindowTo(page, 0);
  checkHeader(await page.evaluate(measureHeader, APP_HEADER_SELECTOR), `${label} (top of page)`, true);
  await scrollWindowTo(page, STICKY_SCROLL_PX);
  checkHeader(await page.evaluate(measureHeader, APP_HEADER_SELECTOR), `${label} (scrolled)`, false);
  await scrollWindowTo(page, 0);
}

/** A lesson's picture sits beside its words; on a phone, between the title and the words. The question box is always on screen. */
export async function assertLessonLayout(page: Page, label: string): Promise<void> {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error(`${label}: page has no fixed viewport`);
  const place = async (name: string, locator: Locator): Promise<Box> => {
    const box = await locator.filter({ visible: true }).boundingBox();
    if (!box) throw new Error(`${label}: no ${name} on screen`);
    return { top: box.y, bottom: box.y + box.height, left: box.x, right: box.x + box.width };
  };
  const picture = await place("widget", page.getByRole("region", { name: PLAYER.picture, exact: true }));
  const title = await place("title", page.locator("h2.pl-title"));
  const question = await place("question", page.getByRole("region", { name: "Question", exact: true }));
  const ask = await place("question box", page.getByRole("textbox", { name: PLAYER.ask }));

  if (viewport.width >= LESSON_SIDE_BY_SIDE) {
    for (const [name, box] of Object.entries({ title, question, ask })) {
      expect(box.left, `${label}: the ${name} sits right of the picture`).toBeGreaterThanOrEqual(picture.right - 1);
    }
  } else {
    expect(title.bottom, `${label}: the title comes above the picture`).toBeLessThanOrEqual(picture.top + 1);
    expect(question.top, `${label}: the question comes under the picture`).toBeGreaterThanOrEqual(picture.bottom - 1);
  }
  expect(ask.top, `${label}: the question box starts on screen`).toBeGreaterThanOrEqual(0);
  expect(ask.bottom, `${label}: the question box is not cut off`).toBeLessThanOrEqual(viewport.height + 1);
}
