// Does every word and graphical mark stand out from what is really behind it? The colors behind it come from a
// screenshot, because they can be a bar, a zone or a gradient. The numbers follow WCAG 2.1 level AA: 4.5 for normal
// text, 3 for large text, and 3 for non-text graphics (bars and chart lines).

export function addColorCheck() {
  const ratioOf = (a, b) => {
    const [light, dark] = [a, b].map(window.look.brightness).sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
  };

  const parseColor = (cssColor) => {
    const pen = (window.look.dot ??= new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true }));
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = cssColor;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
    return { color: [r, g, b], alpha: a / 255 };
  };

  const opacityOf = (el, stop) => {
    let alpha = 1;
    for (let around = el; around && around !== stop; around = around.parentElement) {
      alpha *= Number(getComputedStyle(around).opacity);
    }
    return alpha;
  };

  const sceneGround = (scene, at) => {
    const rect = scene.getBoundingClientRect();
    const probes = [
      [rect.left + 8, rect.top + 8],
      [rect.right - 8, rect.top + 8],
      [rect.left + 8, rect.top + 24],
    ];
    for (const [px, py] of probes) {
      const hit = at(Math.round(px + scrollX), Math.round(py + scrollY));
      if (hit) return hit;
    }
    const bg = getComputedStyle(scene).getPropertyValue("--sc-bg").trim();
    return bg ? parseColor(bg).color : null;
  };

  const textRectsInside = (root) => {
    const rects = [];
    for (const el of [root, ...root.querySelectorAll("*")]) {
      if (el.closest(".sr-only") || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      for (const node of el.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE || !node.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNode(node);
        for (const r of range.getClientRects()) {
          if (r.width > 1 && r.height > 1) {
            rects.push({ left: r.left - 2, right: r.right + 2, top: r.top - 2, bottom: r.bottom + 2 });
          }
        }
      }
    }
    return rects;
  };

  /** Every word or graphical element on the page that is too faint, in the colors it has now. */
  window.look.faint = async (screenshot) => {
    const at = await window.look.pixelsOf(screenshot);
    const words = [...document.querySelectorAll("[data-step]")].flatMap((step) => window.look.wordsIn(step.querySelector(".scene")).flatMap((word) => {
      const contrast = window.look.contrastOf(word, step, at);
      const { fontSize, fontWeight } = getComputedStyle(word.el);
      const large = parseFloat(fontSize) >= 24 || (parseFloat(fontSize) >= 18.6 && Number(fontWeight) >= 600);
      const enough = large ? 3 : 4.5;
      if (contrast === null || contrast >= enough - 0.05) return [];
      const says = `${window.look.quote(word.text)} is too faint to read (contrast ${contrast.toFixed(1)}, needs ${enough}).`;
      return [{ step: Number(step.dataset.step.split(":").pop()), says }];
    }));
    return [...words, ...window.look.graphics(at)];
  };

  /** Every bar (.sc-block) or chart line (.sc-line) whose contrast against the scene background is below 3:1. */
  window.look.graphics = (at) => {
    const enough = 3;
    const findings = [];
    for (const step of document.querySelectorAll("[data-step]")) {
      const scene = step.querySelector(".scene");
      if (!scene) continue;
      const ground = sceneGround(scene, at);
      if (!ground) continue;
      const stepNum = Number(step.dataset.step.split(":").pop());

      for (const el of scene.querySelectorAll(".sc-block")) {
        if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const box = el.getBoundingClientRect();
        if (box.width < 6 || box.height < 6) continue;
        if (opacityOf(el, step) < 0.05) continue;
        const textBoxes = textRectsInside(el);
        const samples = [];
        const xFracs = [0.25, 0.5, 0.75];
        const yFracs = [0.25, 0.75, 0.5];
        for (const yf of yFracs) {
          const y = Math.min(box.bottom - 2, Math.max(box.top + 2, box.top + box.height * yf));
          for (const xf of xFracs) {
            const x = Math.min(box.right - 2, Math.max(box.left + 2, box.left + box.width * xf));
            if (textBoxes.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) continue;
            const px = at(Math.round(x + scrollX), Math.round(y + scrollY));
            if (px) samples.push(px);
          }
        }
        if (!samples.length) continue;
        const contrast = Math.max(...samples.map((px) => ratioOf(px, ground)));
        if (contrast < enough - 0.05) {
          findings.push({
            step: stepNum,
            says: `A block is too faint against the background (contrast ${contrast.toFixed(1)}, needs ${enough}).`,
          });
        }
      }

      for (const el of scene.querySelectorAll(".sc-line")) {
        if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const box = el.getBoundingClientRect();
        if (box.width < 1 && box.height < 1) continue;
        const style = getComputedStyle(el);
        if (!style.stroke || style.stroke === "none") continue;
        const parsed = parseColor(style.stroke);
        const strokeOpacity = Number(style.strokeOpacity);
        const alpha = parsed.alpha * (Number.isFinite(strokeOpacity) ? strokeOpacity : 1) * opacityOf(el, step);
        if (alpha < 0.05) continue;
        const stroke = parsed.color.map((part, i) => part * alpha + ground[i] * (1 - alpha));
        const contrast = ratioOf(stroke, ground);
        if (contrast < enough - 0.05) {
          findings.push({
            step: stepNum,
            says: `A chart line is too faint against the background (contrast ${contrast.toFixed(1)}, needs ${enough}).`,
          });
        }
      }
    }
    return findings;
  };

  /** How much a word stands out: 1 is not at all, 21 is black on white. Null for a word that isn't really there. */
  window.look.contrastOf = ({ el, rows }, step, at) => {
    const { color, alpha } = window.look.inkOf(el, step);
    const grounds = window.look.behind(el, rows[0], at);
    if (alpha < 0.05 || !grounds.length) return null;
    return Math.max(...grounds.map((ground) => {
      const ink = color.map((part, i) => part * alpha + ground[i] * (1 - alpha));
      return ratioOf(ink, ground);
    }));
  };

  /** How bright a color looks, from 0 for black to 1 for white. */
  window.look.brightness = (color) => {
    const [r, g, b] = color.map((part) => (part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  /** The color of a word as red, green and blue, and how solid it is once everything around it is counted. */
  window.look.inkOf = (el, step) => {
    const style = getComputedStyle(el);
    const { color, alpha } = parseColor(el.closest("svg") ? style.fill : style.color);
    return { color, alpha: alpha * opacityOf(el, step) };
  };

  /** Turns a screenshot into a function that gives the color at a point of the page. */
  window.look.pixelsOf = async (screenshot) => {
    const blob = await fetch(`data:image/png;base64,${screenshot}`).then((res) => res.blob());
    const image = await createImageBitmap(blob);
    const pen = (window.look.sheet ??= new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true }));
    [pen.canvas.width, pen.canvas.height] = [image.width, image.height];
    pen.drawImage(image, 0, 0);
    image.close();
    const { data, width, height } = pen.getImageData(0, 0, pen.canvas.width, pen.canvas.height);
    return (x, y) => {
      if (x < 0 || y < 0 || x >= width || y >= height) return null;
      const i = (y * width + x) * 4;
      return data[i + 3] === 255 ? [data[i], data[i + 1], data[i + 2]] : null;
    };
  };

  /** The colors behind a line of text, read in a narrow column just before it and one just after it. */
  window.look.behind = (el, row, at) => {
    const { brightness } = window.look;
    const column = (x) => {
      const colors = [];
      const [top, bottom] = [row.top + scrollY + row.height * 0.28, row.bottom + scrollY - row.height * 0.28];
      for (let y = Math.round(top); y < bottom; y += 1) colors.push(at(Math.round(x + scrollX), y));
      return colors.filter(Boolean).sort((a, b) => brightness(a) - brightness(b));
    };
    const spread = (colors) => brightness(colors[colors.length - 1]) - brightness(colors[0]);
    const middle = (colors) => colors[Math.floor(colors.length / 2)];
    const beside = [column(row.left - 3), column(row.right + 3)].filter((colors) => colors.length > 3);
    const even = beside.filter((colors) => spread(colors) < 0.03);
    if (even.length) return even.map(middle);
    // The next word stands on both sides. The edge of the element can be free of letters.
    const free = [...beside, column(el.getBoundingClientRect().left - 3)].filter((colors) => colors.length > 3).sort((a, b) => spread(a) - spread(b));
    return free.slice(0, 1).map(middle);
  };
}
