/**
 * Quiet-chrome probes shared by the e2e specs:
 * - a page-wide jargon scan with the same rules as src/test/assertNoJargon.ts (course text gets
 *   the "system" tier only; everything else gets "system" + "chrome");
 * - the one-header, control-cap, no-identity and no-/dev checks;
 * - Account menu open/close and a React hydration wait.
 * Every check measures the live DOM and fails with a labelled list of what it found.
 */
import { ACCOUNT_MENU, BRAND } from "../../src/copy/strings";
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

/** Header control caps (interactive controls, logo excluded). */
export const HEADER_CONTROL_CAP = {
  signedIn: 3,
  signedOut: 4,
  signedInPublic: 5,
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
  return page.getByRole("banner").getByRole("button", { name: ACCOUNT_MENU.label, exact: true });
}

export async function openAccountMenu(page: Page): Promise<Locator> {
  await accountButton(page).click();
  const menu = page.getByRole("menu", { name: ACCOUNT_MENU.label });
  await expect(menu).toBeVisible();
  return menu;
}

/** Escape closes the menu and hands focus back to the Account button. */
export async function closeAccountMenu(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu", { name: ACCOUNT_MENU.label })).toHaveCount(0);
  await expect(accountButton(page)).toBeFocused();
}

/** Waits for the header's auth slot to settle: Account when signed in, Sign in when not (except /login). */
export async function waitForHeaderAuth(page: Page, signedIn: boolean): Promise<void> {
  const banner = page.getByRole("banner");
  await expect(banner.getByTestId("account-placeholder")).toHaveCount(0);
  if (signedIn) {
    await expect(accountButton(page)).toBeVisible();
    return;
  }
  const onLogin = new URL(page.url()).pathname === "/login";
  const signInLink = banner.getByRole("link", { name: "Sign in", exact: true });
  if (onLogin) await expect(signInLink).toHaveCount(0);
  else await expect(signInLink).toBeVisible();
}

/** Visible interactive controls in the header, outside open menus/dialogs, minus the logo. */
async function headerControlNames(page: Page): Promise<string[]> {
  return page.getByRole("banner").evaluate(
    (header, { selector, logoLabel }) => {
      const controls = new Set(Array.from(header.querySelectorAll<HTMLElement>(selector)));
      return Array.from(controls)
        .filter((el) => !el.closest("[role=menu], [role=dialog]"))
        .filter((el) => el.getAttribute("aria-label") !== logoLabel)
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return rect.width > 2 && rect.height > 2 && style.visibility !== "hidden" && style.display !== "none";
        })
        .map((el) => el.getAttribute("aria-label") || el.textContent?.trim() || `<${el.tagName.toLowerCase()}>`);
    },
    { selector: HEADER_CONTROL_SELECTOR, logoLabel: BRAND.homeLabel },
  );
}

/** Header text plus its labelling attributes, for the identity check. */
async function headerTextAndLabels(page: Page): Promise<string> {
  return page.getByRole("banner").evaluate((header) => {
    const labels = Array.from(header.querySelectorAll("*")).flatMap((el) =>
      ["aria-label", "title", "alt"].map((name) => el.getAttribute(name) ?? ""),
    );
    return [header.textContent ?? "", ...labels].join("\n");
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
 * One header per page, at most 3 controls on app/lesson pages when signed in (5 on public pages
 * when signed in, 4 when signed out) besides the logo, no identity text and no /dev links.
 * Call after the page's own content is ready.
 */
export async function expectQuietHeader(
  page: Page,
  { signedIn, label }: { signedIn: boolean; label: string },
): Promise<void> {
  await expect(page.getByRole("banner"), `${label}: one banner`).toHaveCount(1);
  const header = page.locator("header[data-variant]").filter({ visible: true });
  await expect(header, `${label}: one app header`).toHaveCount(1);
  const variant = await header.getAttribute("data-variant");
  await waitForHeaderAuth(page, signedIn);
  const names = await headerControlNames(page);
  const cap = !signedIn
    ? HEADER_CONTROL_CAP.signedOut
    : variant === "public"
      ? HEADER_CONTROL_CAP.signedInPublic
      : HEADER_CONTROL_CAP.signedIn;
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
