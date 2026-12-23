// Goes through the lessons, on all screens at the same time.

import { chromium } from "@playwright/test";
import { lookAt, openGallery } from "./gallery.mjs";
import { MODES, POSITIONS, SCREENS } from "./plan.mjs";

/** How many browser pages work at the same time. A quick run needs two for a lesson, so it takes two lessons at once. */
const PAGES = 4;

/** Looks at every lesson, and calls `onLesson` with each one and everything found in it. A quick run looks at fewer screens and positions, in dark mode only. */
export async function checkPictures({ lessons, site, browserPath, quick = false, onLesson }) {
  const wanted = ({ quick: inQuickRun }) => !quick || inQuickRun;
  const [screens, positions, modes] = [SCREENS.filter(wanted), POSITIONS.filter(wanted), quick ? ["dark"] : MODES];
  const waiting = [...lessons];
  const browser = await chromium.launch({ executablePath: browserPath });

  async function work() {
    const views = await Promise.all(screens.map(async (screen) => {
      const page = await browser.newPage();
      await openGallery(page, site, screen);
      return { page, screen };
    }));
    for (let lesson = waiting.shift(); lesson; lesson = waiting.shift()) {
      const found = await Promise.all(views.map(({ page, screen }) => lookAt(page, lesson, { screen, positions, modes })));
      onLesson(lesson, found.flat());
    }
  }

  try {
    await Promise.all(Array.from({ length: Math.min(lessons.length, PAGES / screens.length) }, work));
  } finally {
    await browser.close();
  }
}
