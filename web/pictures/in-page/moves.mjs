// Draws a lesson, and does what a learner can do with it.

export function addMoves() {
  /** Draws a lesson with its controls in one position, and waits until it is there. Returns where the controls are. */
  window.look.show = async (lesson, at) => {
    const before = document.querySelector("[data-gallery-ready]")?.getAttribute("data-gallery-ready") ?? null;
    window.__show([lesson], at);
    const nextFrame = () => new Promise(requestAnimationFrame);
    // Until a picture knows how big it is, it shows a first drawing that is replaced.
    const drawn = () => {
      const ready = document.querySelector("[data-gallery-ready]")?.getAttribute("data-gallery-ready") ?? null;
      if (ready === before) return false;
      const steps = [...document.querySelectorAll("[data-step]")];
      if (steps.length !== lesson.steps.length) return false;
      return steps.every((step) => {
        const canvas = step.querySelector(".scene-canvas");
        return Boolean(canvas?.firstElementChild) && !canvas.querySelector(".scene-first");
      });
    };
    const started = performance.now();
    do {
      if (performance.now() - started > 10_000) throw new Error("it isn't there after 10 seconds");
      await nextFrame();
    } while (!drawn());
    await nextFrame();
    return [...document.querySelectorAll(".scene-foot :is(input, [aria-checked])")].map((el) => el.value || el.ariaChecked).join(" ");
  };

  window.look.paint = async (mode) => {
    document.documentElement.classList.toggle("dark", mode === "dark");
    document.documentElement.dataset.theme = mode;
    // Flush style recalculation before awaiting two compositor frames.
    void document.documentElement.offsetHeight;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  };

  /** In every sorting picture, taps one thing: a place for the card, or "Next card" once it is in the right one. False when all is sorted. */
  window.look.sort = async () => {
    let tapped = false;
    for (const picture of document.querySelectorAll('[data-kind="sort"]')) {
      const next = picture.querySelector(".sc-next");
      const tries = Number(picture.dataset.tries ?? 0);
      const button = next ?? picture.querySelectorAll(".sc-places > button:enabled")[tries];
      picture.dataset.tries = next ? 0 : tries + 1;
      button?.click();
      tapped ||= Boolean(button);
    }
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    return tapped;
  };

  /** Everything that is wrong with what is on the page now. */
  window.look.faults = () => [...document.querySelectorAll("[data-step]")].flatMap((step) => {
    const picture = window.look.read(step);
    const { unreadable, touching, crossedOut, covered, underDots, hiddenArrows } = window.look;
    const checks = [unreadable, touching, crossedOut, covered, underDots, hiddenArrows];
    return checks.flatMap((check) => check(picture)).map((says) => ({ step: picture.step, says }));
  });
}
