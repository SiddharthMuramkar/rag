// Draws a lesson in the picture gallery (/dev/pictures) on one screen, moves its controls, and collects what is wrong.

import { addColorCheck } from "./in-page/colors.mjs";
import { addDrawingChecks } from "./in-page/drawing.mjs";
import { addMoves } from "./in-page/moves.mjs";
import { addReader } from "./in-page/picture.mjs";
import { addWordChecks } from "./in-page/words.mjs";
import { SORTED, SORTING } from "./plan.mjs";

/** Nothing may still be moving or fading in while it is measured. */
const STILL = "*, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition: none !important }";

/** Opens the gallery in an empty browser page. */
export async function openGallery(page, site, screen) {
  await page.setViewportSize({ width: screen.width, height: screen.height });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  for (const add of [addReader, addWordChecks, addDrawingChecks, addColorCheck, addMoves]) await page.addInitScript(add);
  const address = new URL("/dev/pictures?live=1", site).href;
  const reply = await page.goto(address);
  if (!reply?.ok()) throw new Error(`The picture gallery can't be opened at ${address}. It is there when the site runs with RAGBOT_OFFLINE=1.`);
  await page.waitForSelector("html[data-gallery-live]", { state: "attached" });
  await page.addStyleTag({ content: `${STILL}\n${screen.styles ?? ""}` });
  // Words are only as wide as they will be once their font is there. One of the fonts stands in for a font that few computers have.
  await page.evaluate(() => Promise.allSettled([...document.fonts].map((font) => font.load())));
}

/** Draws a lesson with its controls in one position. Returns where they are. */
export const show = (page, lesson, position) => page.evaluate(([drawn, at]) => window.look.show(drawn, at), [lesson, position.at]);

/** What is wrong with what is drawn now: the step, and a sentence. */
export const faults = (page) => page.evaluate(() => window.look.faults());

/** Which words or graphical marks (bars, lines) are too faint in light or dark mode. */
export async function faintWords(page, mode) {
  await page.evaluate((next) => window.look.paint(next), mode);
  const captureAndCheck = async () => {
    const screenshot = await page.screenshot({ type: "png", fullPage: true });
    return page.evaluate((image) => window.look.faint(image), screenshot.toString("base64"));
  };
  const first = await captureAndCheck();
  if (!first.length) return first;
  // Headless Chromium's fullPage captureBeyondViewport can rarely leave an offscreen
  // backdrop-filter card unrasterized under parallel worker load. Confirm each flagged step
  // while scrolled into the active viewport so real contrast faults still fail deterministically.
  const steps = [...new Set(first.map((finding) => finding.step))];
  const confirmed = [];
  try {
    for (const stepNum of steps) {
      await page.evaluate(async (targetStep) => {
        const el = [...document.querySelectorAll("[data-step]")].find(
          (node) => Number(node.dataset.step?.split(":").pop()) === targetStep,
        );
        el?.scrollIntoView({ block: "center", behavior: "instant" });
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      }, stepNum);
      const again = await captureAndCheck();
      confirmed.push(...again.filter((finding) => finding.step === stepNum));
    }
  } finally {
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  return confirmed;
}

/** Everything that is wrong with one lesson on one screen. */
export async function lookAt(page, lesson, { screen, positions, modes }) {
  const found = [];
  const note = (findings, position, mode) => found.push(...findings.map((finding) => ({ ...finding, lesson: lesson.name, screen, position, mode })));
  const noteColors = async (position) => {
    if (screen.colors && position.colors) for (const mode of modes) note(await faintWords(page, mode), position, mode);
  };
  const seen = new Set();
  for (const position of positions) {
    const controls = await show(page, lesson, position).catch(() => null);
    if (controls === null) {
      note([{ step: null, says: "The picture can't be drawn." }], position);
      // What broke is still on the page, so the next lesson gets a fresh one.
      await openGallery(page, new URL(page.url()).origin, screen);
      return found;
    }
    if (seen.has(controls)) continue;
    seen.add(controls);
    note(await faults(page), position);
    await noteColors(position);
  }
  if (lesson.steps.some(({ scene }) => scene.view.kind === "sort")) {
    await show(page, lesson, SORTING);
    while (await page.evaluate(() => window.look.sort())) note(await faults(page), SORTING);
    await noteColors(SORTED);
  }
  // Every screenshot stays in the page's memory until it is cleared, and a run takes over a thousand of them.
  await page.requestGC();
  return found;
}
