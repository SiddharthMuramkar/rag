/** Everything that can be pressed gives a finger at least 44 by 44 pixels, however small it looks. */
import { expect, type E2EFixtures } from "../fixtures";

type Page = E2EFixtures["signedInPage"];

const FINGER = 44;

/** Presses beside each control as well as on it, so an invisible margin around a small one counts. */
export async function expectEasyToTap(page: Page, label: string): Promise<void> {
  const small = await page.evaluate((finger) => {
    const reach = finger / 2 - 1;
    const found = new Set<string>();
    const [left, top] = [window.scrollX, window.scrollY];
    for (const el of document.querySelectorAll<HTMLElement>("button, a[href], summary, input, select, textarea")) {
      const shown = el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !el.closest(".skip-link, .sr-only");
      const insideText = getComputedStyle(el).display === "inline" || el.matches(".pl-word"); // it can't be bigger than its line
      if (!shown || insideText) continue;
      const whole = el.closest("label") ?? el;
      whole.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      const { left: x, top: y, width, height } = whole.getBoundingClientRect();
      const reacts = (dx: number, dy: number) => whole.contains(document.elementFromPoint(x + width / 2 + dx, y + height / 2 + dy));
      if (!reacts(0, 0)) continue; // a bar at the edge of the screen lies over it
      const wide = width >= finger || (reacts(-reach, 0) && reacts(reach, 0));
      const high = height >= finger || (reacts(0, -reach) && reacts(0, reach));
      if (!wide || !high) found.add(`${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}: ${Math.round(width)}x${Math.round(height)}`);
    }
    window.scrollTo(left, top);
    return [...found];
  }, FINGER);
  expect(small, `${label}: less than ${FINGER} px to press`).toEqual([]);
}
