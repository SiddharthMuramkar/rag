// Does every word stand out from what is really behind it? The colors behind it come from a screenshot,
// because they can be a bar, a zone or a gradient. The numbers are the usual ones for text on the web (WCAG 2, level AA).

export function addColorCheck() {
  /** Every word on the page that is too faint, in the colors it has now. */
  window.look.faint = async (screenshot) => {
    const at = await window.look.pixelsOf(screenshot);
    return [...document.querySelectorAll("[data-step]")].flatMap((step) => window.look.wordsIn(step.querySelector(".scene")).flatMap((word) => {
      const contrast = window.look.contrastOf(word, step, at);
      const { fontSize, fontWeight } = getComputedStyle(word.el);
      const large = parseFloat(fontSize) >= 24 || (parseFloat(fontSize) >= 18.6 && Number(fontWeight) >= 600);
      const enough = large ? 3 : 4.5;
      if (contrast === null || contrast >= enough - 0.05) return [];
      const says = `${window.look.quote(word.text)} is too faint to read (contrast ${contrast.toFixed(1)}, needs ${enough}).`;
      return [{ step: Number(step.dataset.step.split(":").pop()), says }];
    }));
  };

  /** How much a word stands out: 1 is not at all, 21 is black on white. Null for a word that isn't really there. */
  window.look.contrastOf = ({ el, rows }, step, at) => {
    const { color, alpha } = window.look.inkOf(el, step);
    const grounds = window.look.behind(el, rows[0], at);
    if (alpha < 0.05 || !grounds.length) return null;
    return Math.max(...grounds.map((ground) => {
      const ink = color.map((part, i) => part * alpha + ground[i] * (1 - alpha));
      const [light, dark] = [ink, ground].map(window.look.brightness).sort((a, b) => b - a);
      return (light + 0.05) / (dark + 0.05);
    }));
  };

  /** How bright a color looks, from 0 for black to 1 for white. */
  window.look.brightness = (color) => {
    const [r, g, b] = color.map((part) => (part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  /** The color of a word as red, green and blue, and how solid it is once everything around it is counted. */
  window.look.inkOf = (el, step) => {
    const pen = (window.look.dot ??= new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true }));
    const style = getComputedStyle(el);
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = el.closest("svg") ? style.fill : style.color;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
    let alpha = a / 255;
    for (let around = el; around !== step; around = around.parentElement) alpha *= Number(getComputedStyle(around).opacity);
    return { color: [r, g, b], alpha };
  };

  /** Turns a screenshot into a function that gives the color at a point of the page. */
  window.look.pixelsOf = async (screenshot) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(screenshot), (letter) => letter.charCodeAt(0))]));
    const pen = (window.look.sheet ??= new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true }));
    [pen.canvas.width, pen.canvas.height] = [image.width, image.height];
    pen.drawImage(image, 0, 0);
    image.close();
    const { data, width } = pen.getImageData(0, 0, pen.canvas.width, pen.canvas.height);
    return (x, y) => {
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
