// Live-CSS contrast and color-vision-deficiency audit for the calmer editorial palette (SPEC-v4 §9.1–§9.3).
// Parses every token directly from scene.css, views.css, and globals.css (zero duplicated hex copies) and enforces
// all 432 WCAG 2.1 + OKLab color-mix() pairs and all 90 Normal / Deuteranopia / Protanopia CVD cells.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

type Rgb = [number, number, number];
type Lab = [number, number, number];
type Stop = { hex: string; alpha: number };
type Rule = { selector: string; body: string };
type AuditRow = { mode: string; group: string; pair: string; fg: string; bg: string; ratio: number; threshold: number; ok: boolean };

const SCENE_ROLES = ["blue", "green", "red", "amber", "violet", "slate"] as const;
const FIN_ROLES = ["cash", "equity", "debt", "growth", "risk", "structure"] as const;

const HERE = dirname(fileURLToPath(import.meta.url));
const sceneCss = readFileSync(resolve(HERE, "scene.css"), "utf8");
const viewsCss = readFileSync(resolve(HERE, "views/views.css"), "utf8");
const globalsCss = readFileSync(resolve(HERE, "../../app/globals.css"), "utf8");

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function topLevelRules(css: string): Rule[] {
  const clean = stripComments(css);
  const rules: Rule[] = [];
  let i = 0;
  while (i < clean.length) {
    while (i < clean.length && /\s/.test(clean[i])) i += 1;
    if (i >= clean.length) break;
    const start = i;
    while (i < clean.length && clean[i] !== "{" && clean[i] !== ";") i += 1;
    if (i >= clean.length) break;
    if (clean[i] === ";") {
      i += 1;
      continue;
    }
    const selector = clean.slice(start, i).replace(/\s+/g, " ").trim();
    let depth = 1;
    const bodyStart = ++i;
    while (i < clean.length && depth > 0) {
      if (clean[i] === "{") depth += 1;
      else if (clean[i] === "}") depth -= 1;
      i += 1;
    }
    const body = clean.slice(bodyStart, i - 1);
    if (!selector.startsWith("@")) rules.push({ selector, body });
  }
  return rules;
}

function parseCustomProps(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const decl of body.split(";")) {
    const colon = decl.indexOf(":");
    if (colon === -1) continue;
    const name = decl.slice(0, colon).trim();
    if (!name.startsWith("--")) continue;
    out[name] = decl.slice(colon + 1).replace(/\s+/g, " ").trim();
  }
  return out;
}

function collectVars(css: string, match: (selector: string) => boolean): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const rule of topLevelRules(css)) {
    if (match(rule.selector)) Object.assign(merged, parseCustomProps(rule.body));
  }
  return merged;
}

function must(vars: Record<string, string>, name: string): string {
  const v = vars[name];
  if (!v) throw new Error(`Missing CSS custom property ${name}`);
  return v;
}

function toHexByte(c: number): string {
  return Math.max(0, Math.min(255, Math.round(c * 255)))
    .toString(16)
    .padStart(2, "0");
}

function rgbToHex([r, g, b]: Rgb): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

function hexToRgb(hex: string): Rgb {
  const h = hex.trim().replace(/^#/, "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) throw new Error(`Invalid hex color: ${hex}`);
  return [parseInt(full.slice(0, 2), 16) / 255, parseInt(full.slice(2, 4), 16) / 255, parseInt(full.slice(4, 6), 16) / 255];
}

function parseColorStop(raw: string): Stop {
  const trimmed = raw.trim();
  if (trimmed.startsWith("#")) return { hex: rgbToHex(hexToRgb(trimmed)), alpha: 1 };
  const m = trimmed.match(/^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([0-9.]+)\s*)?\)$/i);
  if (!m) throw new Error(`Unsupported color token: ${raw}`);
  return {
    hex: rgbToHex([Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255]),
    alpha: m[4] === undefined ? 1 : Number(m[4]),
  };
}

function parseGradientStops(raw: string): Stop[] {
  const matches = [...raw.matchAll(/rgb\(\s*\d+\s+\d+\s+\d+(?:\s*\/\s*[0-9.]+)?\s*\)|#[0-9a-fA-F]{3,6}/g)];
  if (!matches.length) throw new Error(`No color stops found in: ${raw}`);
  return matches.map((m) => parseColorStop(m[0]));
}

function parsePercent(raw: string): number {
  const m = raw.trim().match(/^([0-9.]+)%$/);
  if (!m) throw new Error(`Expected percentage token, got: ${raw}`);
  return Number(m[1]);
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055;
}

function relativeLuminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(srgbToLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const la = relativeLuminance(hexToRgb(hexA));
  const lb = relativeLuminance(hexToRgb(hexB));
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

function rgbToOklab(rgb: Rgb): Lab {
  const [r, g, b] = rgb.map(srgbToLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToRgb([L, a, b]: Lab): Rgb {
  const lc = L + 0.3963377774 * a + 0.2158037573 * b;
  const mc = L - 0.1055613458 * a - 0.0638541728 * b;
  const sc = L - 0.0894841775 * a - 1.291485548 * b;
  const l = lc ** 3;
  const m = mc ** 3;
  const s = sc ** 3;
  return [
    linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

function colorMixOklab(hex1: string, pct1: number, hex2: string): string {
  const w1 = pct1 / 100;
  const w2 = 1 - w1;
  const [l1, a1, b1] = rgbToOklab(hexToRgb(hex1));
  const [l2, a2, b2] = rgbToOklab(hexToRgb(hex2));
  return rgbToHex(oklabToRgb([l1 * w1 + l2 * w2, a1 * w1 + a2 * w2, b1 * w1 + b2 * w2]));
}

function alphaOver(fgHex: string, alpha: number, bgHex: string): string {
  const [r1, g1, b1] = hexToRgb(fgHex);
  const [r2, g2, b2] = hexToRgb(bgHex);
  return rgbToHex([r1 * alpha + r2 * (1 - alpha), g1 * alpha + g2 * (1 - alpha), b1 * alpha + b2 * (1 - alpha)]);
}

function oklabDeltaE(hexA: string, hexB: string): number {
  const [l1, a1, b1] = rgbToOklab(hexToRgb(hexA));
  const [l2, a2, b2] = rgbToOklab(hexToRgb(hexB));
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

function simulateDeuteranopia(hex: string): string {
  const [r, g, b] = hexToRgb(hex).map(srgbToLinear);
  return rgbToHex([
    linearToSrgb(0.367322 * r + 0.860646 * g - 0.227968 * b),
    linearToSrgb(0.280085 * r + 0.672501 * g + 0.047413 * b),
    linearToSrgb(-0.01182 * r + 0.04294 * g + 0.968881 * b),
  ]);
}

function simulateProtanopia(hex: string): string {
  const [r, g, b] = hexToRgb(hex).map(srgbToLinear);
  return rgbToHex([
    linearToSrgb(0.152286 * r + 1.052583 * g - 0.204868 * b),
    linearToSrgb(0.114503 * r + 0.786281 * g + 0.099216 * b),
    linearToSrgb(-0.003882 * r - 0.048116 * g + 1.051998 * b),
  ]);
}

const lightScene = collectVars(sceneCss, (s) => s === ".scene");
const darkScene = collectVars(sceneCss, (s) => s.includes("html.dark .scene"));
const lightGlobal = collectVars(globalsCss, (s) => s === ":root");
const darkGlobal = collectVars(globalsCss, (s) => s.split(",").some((p) => p.trim() === "html.dark"));

describe("live CSS palette contrast and CVD separation (SPEC-v4 §9.1–§9.3)", () => {
  it("passes all 432 WCAG 2.1 + OKLab color-mix() pairs parsed directly from scene.css and globals.css", () => {
    const rows: AuditRow[] = [];
    const check = (mode: string, group: string, pair: string, fg: string, bg: string, threshold: number) => {
      const ratio = contrastRatio(fg, bg);
      rows.push({ mode, group, pair, fg, bg, ratio, threshold, ok: ratio >= threshold });
    };

    const modes = [
      { name: "Light", scene: lightScene, global: lightGlobal },
      { name: "Dark", scene: darkScene, global: darkGlobal },
    ] as const;

    for (const { name, scene, global } of modes) {
      const bg = must(scene, "--sc-bg");
      const card = must(scene, "--sc-card");
      const canvas = must(global, "--canvas");
      const paper = must(global, "--paper");
      const pane = must(global, "--pane");
      const ink = must(global, "--ink");
      const faint = must(scene, "--sc-faint");
      const lit = parsePercent(must(scene, "--sc-lit"));
      const deep = parsePercent(must(scene, "--sc-deep"));
      const onPrimary = must(scene, "--sc-on-primary");

      // Core surfaces & global semantic chrome (15 per mode)
      check(name, "surface", "--ink on --sc-bg", ink, bg, 4.5);
      check(name, "surface", "--ink on --sc-card", ink, card, 4.5);
      check(name, "surface", "--sc-faint on --sc-bg", faint, bg, 4.5);
      check(name, "surface", "--sc-faint on --sc-card", faint, card, 4.5);
      check(name, "surface", "--blue on --paper", must(global, "--blue"), paper, 4.5);
      check(name, "surface", "--blue-deep on --blue-wash", must(global, "--blue-deep"), must(global, "--blue-wash"), 4.5);
      check(name, "surface", "--on-blue on --blue", must(global, "--on-blue"), must(global, "--blue"), 4.5);
      check(name, "surface", "--positive on --paper", must(global, "--positive"), paper, 4.5);
      check(name, "surface", "--danger on --paper", must(global, "--danger"), paper, 4.5);
      const surfaceStops = parseGradientStops(must(scene, "--sc-surface"));
      expect(surfaceStops).toHaveLength(3);
      surfaceStops.forEach((stop, idx) => {
        const comp = alphaOver(stop.hex, stop.alpha, canvas);
        check(name, "surface", `--ink on --sc-surface stop ${idx} over --canvas`, ink, comp, 4.5);
        check(name, "surface", `--sc-faint on --sc-surface stop ${idx} over --canvas`, faint, comp, 4.5);
      });

      // Buttons & focus rings (8 per mode)
      check(name, "buttons_focus", "--sc-on-primary on --btn-primary-solid", onPrimary, must(global, "--btn-primary-solid"), 4.5);
      check(name, "buttons_focus", "--sc-on-primary on --sc-primary-bg", onPrimary, must(scene, "--sc-primary-bg"), 4.5);
      const bgStops = parseGradientStops(must(global, "--btn-primary-bg"));
      const hoverStops = parseGradientStops(must(global, "--btn-primary-bg-hover"));
      expect(bgStops).toHaveLength(2);
      expect(hoverStops).toHaveLength(2);
      check(name, "buttons_focus", "--sc-on-primary on --btn-primary-bg top", onPrimary, alphaOver(bgStops[0].hex, bgStops[0].alpha, paper), 4.5);
      check(name, "buttons_focus", "--sc-on-primary on --btn-primary-bg bot", onPrimary, alphaOver(bgStops[1].hex, bgStops[1].alpha, paper), 4.5);
      check(name, "buttons_focus", "--sc-on-primary on --btn-primary-bg-hover top", onPrimary, alphaOver(hoverStops[0].hex, hoverStops[0].alpha, paper), 4.5);
      check(name, "buttons_focus", "--sc-on-primary on --btn-primary-bg-hover bot", onPrimary, alphaOver(hoverStops[1].hex, hoverStops[1].alpha, paper), 4.5);
      const blueFill = must(scene, "--sc-blue");
      check(name, "buttons_focus", "focus ring (75% --sc-blue) on --sc-bg", alphaOver(blueFill, 0.75, bg), bg, 3.0);
      check(name, "buttons_focus", "focus ring (75% --sc-blue) on --sc-card", alphaOver(blueFill, 0.75, card), card, 3.0);

      // Shared warm ledger receipt paper (10 pairs, declared once on .scene)
      if (name === "Light") {
        for (const [stopName, stopHex] of [
          ["top", must(scene, "--sc-paper-top")],
          ["bot", must(scene, "--sc-paper-bot")],
        ] as const) {
          check(name, "receipt", `--sc-paper-ink on .sc-paper (${stopName})`, must(scene, "--sc-paper-ink"), stopHex, 4.5);
          check(name, "receipt", `--sc-paper-muted on .sc-paper (${stopName})`, must(scene, "--sc-paper-muted"), stopHex, 4.5);
          check(name, "receipt", `--sc-paper-gain on .sc-paper (${stopName})`, must(scene, "--sc-paper-gain"), stopHex, 4.5);
          check(name, "receipt", `--sc-paper-loss on .sc-paper (${stopName})`, must(scene, "--sc-paper-loss"), stopHex, 4.5);
          check(name, "receipt", `--sc-paper-rule on .sc-paper (${stopName})`, must(scene, "--sc-paper-rule"), stopHex, 3.0);
        }
      }

      // Per-role scene checks (24 × 6 = 144 per mode)
      const dullCard = alphaOver(card, 0.88, bg);
      for (const role of SCENE_ROLES) {
        const fill = must(scene, `--sc-${role}`);
        const tInk = must(scene, `--sc-ink-${role}`);
        const on = must(scene, `--sc-on-${role}`);
        const hatch = parseColorStop(must(scene, `--sc-hatch-${role}`));

        check(name, "graphic", `--sc-${role} on --sc-bg`, fill, bg, 3.0);
        check(name, "graphic", `--sc-${role} on --sc-card`, fill, card, 3.0);

        check(name, "text", `--sc-ink-${role} on --sc-bg`, tInk, bg, 4.5);
        check(name, "text", `--sc-ink-${role} on --sc-card`, tInk, card, 4.5);

        const blockTop = colorMixOklab(fill, lit, "#ffffff");
        const blockBot = colorMixOklab(fill, deep, "#000000");
        const hatchTop = alphaOver(hatch.hex, hatch.alpha, blockTop);
        const hatchBot = alphaOver(hatch.hex, hatch.alpha, blockBot);
        check(name, "on-fill", `--sc-on-${role} on --sc-${role}`, on, fill, 4.5);
        check(name, "on-fill", `--sc-on-${role} on .sc-block top`, on, blockTop, 4.5);
        check(name, "on-fill", `--sc-on-${role} on .sc-block bot`, on, blockBot, 4.5);
        check(name, "on-fill", `--sc-on-${role} on .sc-block hatch top`, on, hatchTop, 4.5);
        check(name, "on-fill", `--sc-on-${role} on .sc-block hatch bot`, on, hatchBot, 4.5);

        const pillBg = colorMixOklab(fill, 15, card);
        const winBg = colorMixOklab(fill, 17, card);
        const dblIconBg = alphaOver(fill, 0.16, winBg);
        const triedBg = colorMixOklab(fill, 18, card);
        const zoneBg = alphaOver(fill, 0.11, bg);
        const placeIdle = colorMixOklab(fill, 12, card);
        const placeHover = colorMixOklab(fill, 17, card);
        check(name, "tint", `--sc-ink-${role} on .sc-pill (15%)`, tInk, pillBg, 4.5);
        check(name, "tint", `--sc-ink-${role} on [data-wins] (17%)`, tInk, winBg, 4.5);
        check(name, "tint", `--sc-ink-${role} on .sc-icon inside [data-wins] (16%+17%)`, tInk, dblIconBg, 4.5);
        check(name, "tint", `--ink on [data-wins] ${role} (17%)`, ink, winBg, 4.5);
        check(name, "tint", `--sc-faint on [data-wins] ${role} (17%)`, faint, winBg, 4.5);
        check(name, "tint", `--ink on [data-tried] ${role} (18%)`, ink, triedBg, 4.5);
        check(name, "tint", `--sc-ink-${role} on .sc-zone (11%)`, tInk, zoneBg, 4.5);
        check(name, "tint", `--sc-ink-${role} on .sc-places idle (12%)`, tInk, placeIdle, 4.5);
        check(name, "tint", `--sc-ink-${role} on .sc-places hover (17%)`, tInk, placeHover, 4.5);
        check(name, "tint", `--sc-faint on .sc-places hover ${role} (17%)`, faint, placeHover, 4.5);

        check(name, "dull", `[data-dull] --sc-ink-${role} (0.88) on card`, alphaOver(tInk, 0.88, dullCard), dullCard, 4.5);

        check(name, "marks", `.sc-dash/.sc-upright/.sc-stem (${role}, 82% --ti)`, alphaOver(tInk, 0.82, bg), bg, 3.0);
        check(name, "marks", `.sc-dash.sc-thin (${role}, 82%*0.85 --ti)`, alphaOver(tInk, 0.82 * 0.85, bg), bg, 3.0);
        check(name, "marks", `.sc-ghost border (${role}, 80% --ti)`, alphaOver(tInk, 0.8, bg), bg, 3.0);
        check(name, "marks", `.sc-stretch > i border (${role}, 75% --ti)`, alphaOver(tInk, 0.75, bg), bg, 3.0);
      }

      // [data-dull] neutral inks (2 per mode)
      check(name, "dull", "[data-dull] --ink (0.88) on card", alphaOver(ink, 0.88, dullCard), dullCard, 4.5);
      check(name, "dull", "[data-dull] --sc-faint (0.88) on card", alphaOver(faint, 0.88, dullCard), dullCard, 4.5);

      // Global --fin-* tokens (7 × 6 = 42 per mode)
      for (const role of FIN_ROLES) {
        const fill = must(global, `--fin-${role}`);
        const roleBg = must(global, `--fin-${role}-bg`);
        const border = must(global, `--fin-${role}-border`);
        const roleInk = must(global, `--fin-${role}-ink`);
        check(name, "fin", `--fin-${role} on --paper`, fill, paper, 3.0);
        check(name, "fin", `--fin-${role} on --fin-${role}-bg`, fill, roleBg, 3.0);
        check(name, "fin", `--fin-${role}-border on --paper`, border, paper, 3.0);
        check(name, "fin", `--fin-${role}-border on --pane`, border, pane, 3.0);
        check(name, "fin", `--fin-${role}-border on --fin-${role}-bg`, border, roleBg, 3.0);
        check(name, "fin", `--fin-${role}-ink on --paper`, roleInk, paper, 4.5);
        check(name, "fin", `--fin-${role}-ink on --fin-${role}-bg`, roleInk, roleBg, 4.5);
      }
    }

    expect(rows).toHaveLength(432);
    const failures = rows
      .filter((r) => !r.ok)
      .map((r) => `[${r.mode}/${r.group}] ${r.pair}: ${r.fg} on ${r.bg} = ${r.ratio.toFixed(2)}:1 (need >= ${r.threshold})`);
    expect(failures).toEqual([]);
  });

  it("clears all 90 Normal, Deuteranopia, and Protanopia OKLab dE cells across Light and Dark palettes", () => {
    let checked = 0;
    const failures: string[] = [];

    for (const [mode, scene] of [
      ["Light", lightScene],
      ["Dark", darkScene],
    ] as const) {
      for (let i = 0; i < SCENE_ROLES.length; i += 1) {
        for (let j = i + 1; j < SCENE_ROLES.length; j += 1) {
          const a = SCENE_ROLES[i];
          const b = SCENE_ROLES[j];
          const fa = must(scene, `--sc-${a}`);
          const fb = must(scene, `--sc-${b}`);
          const pairs: Array<[string, number, number]> = [
            ["Normal", oklabDeltaE(fa, fb), 0.1],
            ["Deuteranopia", oklabDeltaE(simulateDeuteranopia(fa), simulateDeuteranopia(fb)), 0.07],
            ["Protanopia", oklabDeltaE(simulateProtanopia(fa), simulateProtanopia(fb)), 0.07],
          ];
          for (const [vision, de, floor] of pairs) {
            checked += 1;
            if (de < floor) failures.push(`${mode} ${vision} ${a}-${b}: dE=${de.toFixed(3)} < ${floor}`);
          }
        }
      }
    }

    expect(checked).toBe(90);
    expect(failures).toEqual([]);
  });

  it("keeps OKLab-only mixing, tokenized receipt paper, and forced-colors rules intact", () => {
    for (const [file, css] of [
      ["scene.css", sceneCss],
      ["views.css", viewsCss],
      ["globals.css", globalsCss],
    ] as const) {
      expect(css, `${file} must not use in oklch`).not.toMatch(/\bin\s+oklch\b/i);
    }

    const paperRules = topLevelRules(viewsCss).filter((r) => r.selector.includes(".sc-paper"));
    expect(paperRules.length).toBeGreaterThan(0);
    for (const rule of paperRules) {
      expect(rule.body, `${rule.selector} must use --sc-paper-* tokens`).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
    }

    expect(viewsCss).toContain(".sc-win-mark { color: Highlight; }");
    expect(viewsCss).toContain('.sc-figure[data-group="1"] { fill: Canvas; stroke: Highlight; }');
  });
});
