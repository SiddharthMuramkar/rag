// Is every word whole, big enough, inside its picture, and apart from the other words?

export function addWordChecks() {
  /** Smaller letters than this, in pixels, are hard to read on a phone. */
  window.look.SMALLEST = 10.4;

  window.look.unreadable = ({ words, card, canvas, kind }) => {
    const { quote, SMALLEST } = window.look;
    const [edge, area] = [card.getBoundingClientRect(), canvas.getBoundingClientRect()];
    const crowd = kind === "people" ? Math.min(...[...canvas.querySelectorAll("svg.sc-svg g")].map((g) => g.getBoundingClientRect().top)) : Infinity;
    const inPicture = words.flatMap((word) => {
      const { box, size, text } = word;
      return [
        size < SMALLEST && `${quote(text)} is too small to read (${size.toFixed(1)} pixels).`,
        (box.left < edge.left + 1 || box.right > edge.right - 1) && `${quote(text)} sticks out of the card.`,
        box.top < area.top - 12 && `${quote(text)} runs into the words above the picture.`,
        box.bottom > area.bottom + 7 && `${quote(text)} runs into the words under the picture.`,
        box.bottom > crowd + 3 && `${quote(text)} lies over the crowd.`,
        window.look.isCut(word, canvas) && `${quote(text)} is cut off.`,
      ].filter(Boolean);
    });
    const around = [...card.querySelectorAll(".scene-title, .scene-say, .scene-foot *")].filter((el) =>
      el.tagName !== "INPUT" && !el.closest(".sr-only") && getComputedStyle(el).display !== "inline" && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2);
    return [...inPicture, ...around.map((el) => `${quote(el.textContent)} is cut off.`)];
  };

  /** Whether a word is bigger than something around it that hides what sticks out. */
  window.look.isCut = ({ el, box, rows }, canvas) => {
    // A line of text is taller than its letters, so a little of its height may go.
    const air = (box.bottom - box.top) * (rows.length > 1 ? 0.04 : 0.17);
    for (let around = el; around !== canvas; around = around.parentElement) {
      const style = getComputedStyle(around);
      if (style.overflowX === "visible" && style.overflowY === "visible" && style.clipPath === "none") continue;
      const room = around.getBoundingClientRect();
      if (box.left < room.left - 0.6 || box.right > room.right + 0.6 || box.top + air < room.top - 0.6 || box.bottom - air > room.bottom + 0.6) return true;
    }
    return false;
  };

  window.look.touching = ({ words }) => {
    const { quote, overlap } = window.look;
    return words.flatMap((a, i) => words.slice(i + 1).flatMap((b) => {
      if (a.el.contains(b.el) || b.el.contains(a.el)) return [];
      const [across, down] = overlap(a.box, b.box);
      if (across > 1.5 && down > 3.5) return [`${quote(a.text)} and ${quote(b.text)} touch.`];
      // Words that belong together may stand close. So may labels, which have an edge of their own.
      const separate = a.el.parentElement !== b.el.parentElement && !a.label && !b.label && a.el.closest("svg") === b.el.closest("svg");
      return separate && down > 6 && across > -2.5 ? [`${quote(a.text)} and ${quote(b.text)} almost touch.`] : [];
    }));
  };
}
