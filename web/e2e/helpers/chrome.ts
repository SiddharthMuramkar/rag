/**
 * Quiet-chrome probes shared by the e2e specs:
 * - a page-wide jargon scan with the same rules as src/test/assertNoJargon.ts (course text gets
 *   the "system" tier only; everything else gets "system" + "chrome");
 * - the one-header, control-cap, no-identity and no-/dev checks;
 * - Account menu open/close and a React hydration wait.
 * Every check measures the live DOM and fails with a labelled list of what it found.
 */
import { BRAND } from "../../src/copy/strings";
import {
  CHROME_TIERS,
  COURSE_CONTENT_TIERS,
  findJargon,
  formatJargonHit,
  type JargonHit,
} from "../../src/copy/jargon";
import { OFFLINE_MOCK_USER } from "../../src/lib/auth/config";
import { expect, type E2EFixtures } from "../fixtures";

type Page = E2EFixtures["signedInPage"];
type Locator = ReturnType<Page["locator"]>;

/** Accessible name of AuthNavControl's trigger button and popover menu. */
export const ACCOUNT_MENU_LABEL = "Account menu";

/** Selector matching both public (SiteHeader) and app/lesson/test (lg-glass-bar) headers. */
export const APP_HEADER_SELECTOR = "header.rex-glass-nav, header.lg-glass-bar";

/** Logo aria-labels excluded from the interactive header control cap. */
const LOGO_LABELS = new Set<string>([BRAND.homeLabel, "Back to Diversified home"]);

/** Same constants as src/test/assertNoJargon.ts (that module is Vitest-side; this runs in a page). */
const COURSE_CONTENT_SELECTOR = "[data-course-content]";
const CHECKED_ATTRIBUTES = [
  "aria-label",
  "title",
  "placeholder",
  "alt",
  "aria-description",
  "aria-valuetext",
] as const;
const SKIPPED_TAGS = ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"] as const;

/** Header control caps (visible interactive controls outside open menus/dialogs, logo excluded). */
export const HEADER_CONTROL_CAP = {
  signedOut: 4,
  signedInPublic: 5,
  lesson: 4,
  test: 2,
  app: 6,
} as const;

const HEADER_CONTROL_SELECTOR = [
  "a[href]",
  "button",
  "input:not([type=hidden])",
  "select",
  "textarea",
  "summary",
  "[role=button]",
  "[role=link]",
  "[role=switch]",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

interface JargonTarget {
  text: string;
  course: boolean;
  where: string;
}

interface CollectArgs {
  courseSelector: string;
  attributes: readonly string[];
  skippedTags: readonly string[];
}

/** Runs in the page: the text runs and text-bearing attributes assertNoJargon checks. */
function collectJargonTargets(args: CollectArgs): JargonTarget[] {
  const skipped = new Set(args.skippedTags);
  const isSkipped = (element: Element | null): boolean => {
    for (let node = element; node; node = node.parentElement) {
      if (skipped.has(node.tagName)) return true;
    }
    return false;
  };
  const describe = (element: Element): string => {
    const tag = element.tagName.toLowerCase();
    const role = element.getAttribute("role");
    return role ? `<${tag} role="${role}">` : `<${tag}>`;
  };
  const inCourse = (element: Element) => element.closest(args.courseSelector) !== null;

  const runs: Array<{ text: string; parent: Element }> = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let previous: Text | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const textNode = node as Text;
    const parent = textNode.parentElement;
    if (!parent || isSkipped(parent)) {
      previous = null;
      continue;
    }
    const last = runs.at(-1);
    if (previous && last && previous.nextSibling === textNode && last.parent === parent) {
      last.text += textNode.data;
    } else {
      runs.push({ text: textNode.data, parent });
    }
    previous = textNode;
  }

  const targets: JargonTarget[] = [{ text: document.title, course: false, where: "document title" }];
  for (const run of runs) {
    if (!run.text.trim()) continue;
    targets.push({ text: run.text, course: inCourse(run.parent), where: `text of ${describe(run.parent)}` });
  }
  for (const element of [document.body, ...Array.from(document.body.querySelectorAll("*"))]) {
    if (isSkipped(element)) continue;
    for (const name of args.attributes) {
      const value = element.getAttribute(name);
      if (value) targets.push({ text: value, course: inCourse(element), where: `${name} of ${describe(element)}` });
    }
  }
  return targets;
}

function isAllowed(hit: JargonHit, allow: readonly string[]): boolean {
  const match = hit.match.toLowerCase();
  return allow.some((entry) => entry === hit.id || entry.toLowerCase() === match);
}

/** Every banned term on the page right now, one formatted line per hit. */
export async function findPageJargon(page: Page, allow: readonly string[] = []): Promise<string[]> {
  const targets = await page.evaluate(collectJargonTargets, {
    courseSelector: COURSE_CONTENT_SELECTOR,
    attributes: CHECKED_ATTRIBUTES,
    skippedTags: SKIPPED_TAGS,
  });
  const lines: string[] = [];
  for (const target of targets) {
    const tiers = target.course ? COURSE_CONTENT_TIERS : CHROME_TIERS;
    for (const hit of findJargon(target.text, tiers)) {
      if (!isAllowed(hit, allow)) lines.push(formatJargonHit(hit, target.where));
    }
  }
  return lines;
}

export async function expectNoJargon(page: Page, label: string, allow: readonly string[] = []): Promise<void> {
  const hits = await findPageJargon(page, allow);
  expect(hits, `${label}: jargon learners would see`).toEqual([]);
}

export function accountButton(page: Page): Locator {
  return page.getByRole("banner").getByRole("button", { name: ACCOUNT_MENU_LABEL, exact: true });
}

export async function openAccountMenu(page: Page): Promise<Locator> {
  await accountButton(page).click();
  const menu = page.getByRole("menu", { name: ACCOUNT_MENU_LABEL });
  await expect(menu).toBeVisible();
  return menu;
}

/** Escape closes the menu and hands focus back to the Account menu button. */
export async function closeAccountMenu(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu", { name: ACCOUNT_MENU_LABEL })).toHaveCount(0);
  await expect(accountButton(page)).toBeFocused();
}

/**
 * Waits for the header's auth slot to settle:
 * - Signed in: Account menu trigger is visible (on mobile public SiteHeader, Account lives inside
 *   the mobile navigation sheet so the "Open navigation menu" trigger is visible instead).
 * - Signed out: no Account menu trigger or loading placeholder is shown.
 */
export async function waitForHeaderAuth(page: Page, signedIn: boolean): Promise<void> {
  const banner = page.getByRole("banner");
  await expect(banner.getByTestId("account-placeholder")).toHaveCount(0);
  if (signedIn) {
    const mobilePublicHeader = await banner.evaluate(
      (el) => el.classList.contains("rex-glass-nav") && window.innerWidth < 768,
    );
    if (mobilePublicHeader) {
      await expect(banner.getByRole("button", { name: "Open navigation menu" })).toBeVisible();
    } else {
      await expect(accountButton(page)).toBeVisible();
    }
    return;
  }
  await expect(accountButton(page)).toHaveCount(0);
}

/** Visible interactive controls in the header, outside open menus/dialogs, minus the logo. */
async function headerControlNames(page: Page): Promise<string[]> {
  return page.getByRole("banner").evaluate(
    (header, { selector, logoLabels }) => {
      const excluded = new Set(logoLabels);
      const controls = new Set(Array.from(header.querySelectorAll<HTMLElement>(selector)));
      return Array.from(controls)
        .filter((el) => !el.closest("[role=menu], [role=dialog]"))
        .filter((el) => !excluded.has(el.getAttribute("aria-label") ?? ""))
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return rect.width > 2 && rect.height > 2 && style.visibility !== "hidden" && style.display !== "none";
        })
        .map((el) => el.getAttribute("aria-label") || el.textContent?.trim() || `<${el.tagName.toLowerCase()}>`);
    },
    { selector: HEADER_CONTROL_SELECTOR, logoLabels: Array.from(LOGO_LABELS) },
  );
}

/** Persistent header bar text and labelling attributes (excluding open menu/dialog popovers). */
async function headerTextAndLabels(page: Page): Promise<string> {
  return page.getByRole("banner").evaluate((header) => {
    const parts: string[] = [];
    const walker = document.createTreeWalker(header, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = (node as Text).parentElement;
      if (!parent || parent.closest("[role=menu], [role=dialog]")) continue;
      if (node.textContent?.trim()) parts.push(node.textContent);
    }
    for (const el of Array.from(header.querySelectorAll("*"))) {
      if (el.closest("[role=menu], [role=dialog]")) continue;
      for (const name of ["aria-label", "title", "alt"]) {
        const value = el.getAttribute(name);
        if (value) parts.push(value);
      }
    }
    return parts.join("\n");
  });
}

/** The header never shows who is signed in: no email, no first or last name. */
export async function expectNoIdentityInHeader(page: Page, label: string): Promise<void> {
  const text = await headerTextAndLabels(page);
  expect(text, `${label}: header shows an email address`).not.toMatch(/[^\s@]+@[^\s@]+\.[a-z]{2,}/i);
  for (const name of [OFFLINE_MOCK_USER.firstName, OFFLINE_MOCK_USER.lastName]) {
    if (name) expect(text, `${label}: header shows the learner's name`).not.toMatch(new RegExp(`\\b${name}\\b`));
  }
}

/** No link anywhere on the page points into the /dev tools. */
export async function expectNoDevLinks(page: Page, label: string): Promise<void> {
  await expect(page.locator('a[href^="/dev"]'), `${label}: /dev link`).toHaveCount(0);
  const devHrefs = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"))
      .map((a) => new URL(a.href, location.href))
      .filter((url) => url.origin === location.origin && /^\/dev(\/|$)/.test(url.pathname))
      .map((url) => url.href),
  );
  expect(devHrefs, `${label}: links into /dev`).toEqual([]);
}

/**
 * One header per page, control count within route cap besides the logo, no identity text in the
 * persistent bar, and no /dev links. Call after the page's own content is ready.
 */
export async function expectQuietHeader(
  page: Page,
  { signedIn, label }: { signedIn: boolean; label: string },
): Promise<void> {
  await expect(page.getByRole("banner"), `${label}: one banner`).toHaveCount(1);
  const header = page.locator(APP_HEADER_SELECTOR).filter({ visible: true });
  await expect(header, `${label}: one app header`).toHaveCount(1);
  const isPublic = await header.evaluate((el) => el.classList.contains("rex-glass-nav"));
  const variant = await header.getAttribute("data-variant");
  const pathname = new URL(page.url()).pathname;
  await waitForHeaderAuth(page, signedIn);
  const names = await headerControlNames(page);
  const cap = !signedIn
    ? HEADER_CONTROL_CAP.signedOut
    : isPublic
      ? HEADER_CONTROL_CAP.signedInPublic
      : variant === "lesson"
        ? HEADER_CONTROL_CAP.lesson
        : pathname.startsWith("/test/")
          ? HEADER_CONTROL_CAP.test
          : HEADER_CONTROL_CAP.app;
  expect(names.length, `${label}: header controls [${names.join(", ")}] exceed ${cap}`).toBeLessThanOrEqual(cap);
  await expectNoIdentityInHeader(page, label);
  await expectNoDevLinks(page, label);
}

/** Resolves once React has hydrated `locator` (React attaches its fiber to hydrated nodes). */
export async function waitForHydration(locator: Locator): Promise<void> {
  await expect
    .poll(() => locator.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactFiber$"))))
    .toBe(true);
}
