// Reads one picture: where its words, labels, lines and dots are on the screen. The other files in this folder judge what it finds.
//
// Everything in this folder runs in the page, not in Node. gallery.mjs hands these functions to the browser as they are,
// so they can use what the browser offers and what is in `window.look`, but nothing else from outside themselves.

export function addReader() {
  window.look = {
    /** The first words of a text, as the report shows them. */
    quote(text) {
      const words = text.trim().replace(/\s+/g, " ");
      return `“${words.length > 40 ? `${words.slice(0, 40)}…` : words}”`;
    },

    /** By how many pixels two boxes overlap, across and down. Below zero, it's the gap between them. */
    overlap: (a, b) => [
      Math.min(a.right, b.right) - Math.max(a.left, b.left),
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
    ],

    inside: ([x, y], box, margin = 0) =>
      x > box.left - margin && x < box.right + margin && y > box.top - margin && y < box.bottom + margin,

    /** Everything the checks need to know about the picture of one step. */
    read(step) {
      const card = step.querySelector(".scene");
      const canvas = card.querySelector(".scene-canvas");
      const kind = card.dataset.kind;
      return {
        step: Number(step.dataset.step.split(":").pop()),
        kind,
        card,
        canvas,
        words: window.look.wordsIn(canvas),
        // What follows a label's own words is only for a screen reader.
        labels: [...canvas.querySelectorAll(".sc-pill")].map((el) => ({ box: el.getBoundingClientRect(), text: el.firstChild.textContent })),
        lines: window.look.linesIn(canvas, kind),
        dots: window.look.dotsIn(canvas, kind),
      };
    },

    /** Every piece of text: one box around it all, and one for each line it takes. */
    wordsIn(root) {
      const zoomed = root.querySelector(".sc-zoom");
      const zoom = zoomed ? zoomed.getBoundingClientRect().width / zoomed.offsetWidth : 1;
      return [...root.querySelectorAll("*")].flatMap((el) => {
        const own = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
        const seen = el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest(".sr-only");
        if (!own.length || !seen) return [];
        const rows = own.flatMap((node) => {
          const range = document.createRange();
          range.selectNode(node);
          return [...range.getClientRects()].filter((row) => row.width > 1 && row.height > 1);
        });
        if (!rows.length) return [];
        const box = {
          left: Math.min(...rows.map((row) => row.left)), right: Math.max(...rows.map((row) => row.right)),
          top: Math.min(...rows.map((row) => row.top)), bottom: Math.max(...rows.map((row) => row.bottom)),
        };
        const text = own.map((node) => node.textContent).join(" ");
        return [{ el, rows, box, text, size: parseFloat(getComputedStyle(el).fontSize) * zoom, label: el.closest(".sc-pill") }];
      });
    },

    /** Every line, as points three pixels apart. The thin lines of a grid are `faint`: words may stand close to them. */
    linesIn(canvas, kind) {
      const pointsOf = (length, at) => {
        const parts = Math.ceil(length / 3);
        return Array.from({ length: parts + 1 }, (_, i) => at(i / parts));
      };
      // Some lines are thin boxes, lying or upright.
      const ruled = [...canvas.querySelectorAll(".sc-dash, .sc-rule, .sc-stem")].flatMap((el) => {
        const box = el.getBoundingClientRect();
        const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
        const lying = box.width >= box.height;
        const at = (share) => (lying ? [box.left + share * box.width, y] : [x, box.top + share * box.height]);
        const length = Math.max(box.width, box.height);
        const faint = el.classList.contains("sc-rule") && kind !== "gauge";
        return length < 6 ? [] : [{ el, faint, width: 2, points: pointsOf(length, at) }];
      });
      // The others are drawn.
      const drawn = [...canvas.querySelectorAll("svg.sc-svg line, svg.sc-svg path")].flatMap((el) => {
        const style = getComputedStyle(el);
        const length = el.getTotalLength();
        const filled = el.tagName === "path" && style.fill !== "none";
        if (style.stroke === "none" || filled || el.closest("defs, clipPath") || !length) return [];
        const onScreen = ({ x, y }) => new DOMPoint(x, y).matrixTransform(el.getScreenCTM());
        const points = pointsOf(length, (share) => onScreen(el.getPointAtLength(share * length))).map(({ x, y }) => [x, y]);
        // A line can be longer than the part of it that is shown.
        const mask = document.getElementById(el.getAttribute("clip-path")?.slice("url(#".length, -1) ?? "")?.firstElementChild;
        const shown = mask ? window.look.corners(mask, onScreen) : el.closest("svg").getBoundingClientRect();
        const faint = el.getAttribute("stroke") === "var(--sc-line)";
        return [{ el, faint, width: parseFloat(style.strokeWidth), points: points.filter((point) => window.look.inside(point, shown, 1)) }];
      });
      return [...ruled, ...drawn];
    },

    /** The box on the screen of a rectangle that is only used as a mask, which has no box of its own. */
    corners(rect, onScreen) {
      const [x, y, width, height] = ["x", "y", "width", "height"].map((name) => Number(rect.getAttribute(name)));
      const [from, to] = [onScreen({ x, y }), onScreen({ x: x + width, y: y + height })];
      return { left: from.x, top: from.y, right: to.x, bottom: to.y };
    },

    /** The dots of a chart. The ones that travel along an arrow don't count. */
    dotsIn(canvas, kind) {
      const round = [...canvas.querySelectorAll("svg.sc-svg circle")].filter((el) => {
        const style = getComputedStyle(el);
        return style.offsetPath === "none" && Number(style.fillOpacity) > 0.3;
      });
      const onMap = kind === "map" ? [...canvas.querySelectorAll(".sc-block")].filter((el) => el.offsetWidth < 24) : [];
      return [...round, ...onMap].map((el) => {
        const box = el.getBoundingClientRect();
        return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2, r: box.width / 2 };
      });
    },
  };
}
