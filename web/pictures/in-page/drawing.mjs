// Does a line run through a word, or does a label or a dot cover something that has to be seen?

export function addDrawingChecks() {
  window.look.crossedOut = ({ words, lines, kind }) => {
    const { quote, inside } = window.look;
    const before = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    return lines.flatMap((line) => words.filter((word) => {
      if (line.faint && (word.label || !["scatter", "curve", "map"].includes(kind))) return false;
      // A label, a bar and a card have a background. What was drawn before them can't be seen through it.
      const ground = word.label ?? word.el.closest(".sc-block, .sc-card");
      if (ground && before(line.el, ground)) return false;
      return word.rows.some((row) => {
        const letters = { left: row.left + 1, right: row.right - 1, top: row.top + row.height * 0.2, bottom: row.bottom - row.height * 0.24 };
        return line.points.filter((point) => inside(point, letters)).length >= 2;
      });
    }).map((word) => `${line.faint ? "A faint line" : "A line"} runs through ${quote(word.text)}.`));
  };

  window.look.covered = ({ labels, dots, lines, canvas, kind }) => {
    const { quote, inside, overlap } = window.look;
    const bars = kind === "bars" ? [...canvas.querySelectorAll(".sc-block")].map((el) => el.getBoundingClientRect()) : [];
    // The fine red lines of a scatter only show how far each dot is off, so a label may lie on them.
    const curves = lines.filter((line) => ["curve", "scatter"].includes(kind) && !line.faint && line.width > 1.9 && !line.el.classList.contains("t-red"));
    return labels.flatMap(({ box, text }) => {
      const named = dots.filter((dot) => dot.r >= 7 && inside([dot.x, dot.y], box, dot.r * 0.45));
      const small = dots.filter((dot) => dot.r < 7 && inside([dot.x, dot.y], box, 1));
      const corner = bars.some((bar) => {
        const [across, down] = overlap(box, bar);
        return across > 3 && down > 3 && box.left < bar.left - 2 !== box.right > bar.right + 2;
      });
      return [
        named.length > 0 && !["people", "flow"].includes(kind) && `${quote(text)} covers a dot.`,
        // In a crowd of dots, one or two may be hidden.
        small.length > 2 && kind === "scatter" && `${quote(text)} covers ${small.length} small dots.`,
        curves.some((line) => line.points.filter((point) => inside(point, box)).length > 10) && `${quote(text)} covers a piece of a line.`,
        corner && `${quote(text)} covers the corner of a bar.`,
      ].filter(Boolean);
    });
  };

  /** A dot with a name, or one of a hundred, may not lie on a word. Its own label is placed beside it. */
  window.look.underDots = ({ words, dots, kind }) => {
    if (["people", "flow"].includes(kind)) return [];
    const { quote, inside } = window.look;
    const large = dots.filter((dot) => dot.r >= 7 || kind === "dots");
    const letters = ({ rows }) => rows.map((row) => ({ left: row.left, right: row.right, top: row.top + row.height * 0.2, bottom: row.bottom - row.height * 0.24 }));
    return words.filter((word) => !word.label && letters(word).some((box) => large.some((dot) => inside([dot.x, dot.y], box, dot.r + 1))))
      .map((word) => `A dot lies on ${quote(word.text)}.`);
  };

  /** In a picture of who gives what to whom, every arrow has to be seen, on its own. */
  window.look.hiddenArrows = ({ labels, lines, canvas, kind }) => {
    if (kind !== "flow") return [];
    const { quote, inside } = window.look;
    const arrows = lines.filter((line) => line.el.tagName === "path");
    const name = (i) => (labels[i] ? quote(labels[i].text) : `number ${i + 1}`);
    const solid = [...labels.map((label) => label.box), ...[...canvas.querySelectorAll(".sc-card")].map((el) => el.getBoundingClientRect())];
    return arrows.flatMap((arrow, i) => {
      // The points are three pixels apart, and the head of the arrow takes the last twelve.
      const whole = arrow.points.length * 3 - 12;
      const seen = arrow.points.filter((point) => !solid.some((box) => inside(point, box))).length * 3 - 12;
      const twins = arrows.slice(i + 1).filter((other) =>
        arrow.points.filter(([x, y]) => other.points.some((point) => Math.hypot(x - point[0], y - point[1]) < 4)).length > arrow.points.length * 0.4);
      return [
        ...(seen < 36 && seen < whole - 12 ? [`Too little can be seen of the arrow ${name(i)}.`] : []),
        ...twins.map((other) => `The arrows ${name(i)} and ${name(arrows.indexOf(other))} lie on top of each other.`),
      ];
    });
  };
}
