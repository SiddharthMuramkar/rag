// Goes through the lessons, on all screens at the same time.

import { availableParallelism } from "node:os";
import { chromium } from "@playwright/test";
import { lookAt, openGallery } from "./gallery.mjs";
import { MODES, POSITIONS, SCREENS } from "./plan.mjs";

/** How many independent Chromium workers run in parallel, scaled to CPU cores (1 on 2-core CI, 4 on 8-core hosts). */
const MAX_WORKERS = Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2)));

/** Looks at every lesson, and calls `onLesson` with each one and everything found in it. A quick run looks at fewer screens and positions, in dark mode only. */
export async function checkPictures({ lessons, site, browserPath, quick = false, onLesson }) {
  const wanted = ({ quick: inQuickRun }) => !quick || inQuickRun;
  const [screens, positions, modes] = [SCREENS.filter(wanted), POSITIONS.filter(wanted), quick ? ["dark"] : MODES];
  const waiting = [...lessons];

  async function work() {
    const browser = await chromium.launch({ executablePath: browserPath });
    try {
      const views = await Promise.all(screens.map(async (screen) => {
        const page = await browser.newPage();
        await openGallery(page, site, screen);
        return { page, screen };
      }));
      for (let lesson = waiting.shift(); lesson; lesson = waiting.shift()) {
        const found = await Promise.all(views.map(({ page, screen }) => lookAt(page, lesson, { screen, positions, modes })));
        onLesson(lesson, found.flat());
      }
    } finally {
      await browser.close();
    }
  }

  const workers = Math.max(1, Math.min(lessons.length, MAX_WORKERS));
  await Promise.all(Array.from({ length: workers }, work));
}
