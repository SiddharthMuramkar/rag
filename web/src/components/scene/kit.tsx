"use client";

// Shared pieces for lesson pictures: measuring, gliding numbers, chart maths, labels and bold text.

import { createContext, Fragment, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import type { Tone, ToneRule } from "@/generated/lesson-steps";
import type { SceneReader } from "@/lib/scene/state";
import { formatValue, type Write } from "@/lib/scene/text";
import { together } from "./measure";
import { clamp, pillWidth } from "./place";

export { clamp };

export interface ViewProps<V> {
  view: V;
  r: SceneReader;
  w: number;
  h: number;
  /** Move a control, as if the learner had. `live` means a finger is still down. */
  onSet: (id: string, value: number | string | boolean, live?: boolean) => void;
}

/**
 * How numbers are written in the pictures below here. A page about other money than dollars provides its own writer:
 * it gets the same formats as `formatValue`, and may write "$bigs" like "$big" when it has no shorter form.
 */
export const WriteContext = createContext<Write>(formatValue);

/** True while a finger is on a control, so the picture follows without gliding. */
export const LiveContext = createContext(false);

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The usual drawing size, for when nothing can be measured. */
const USUAL = { w: 560, h: 300 };

/** The real size of an element, or null until the browser has laid it out. */
export function useSize(ref: RefObject<HTMLElement | null>): { w: number; h: number } | null {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = Math.round(el.clientWidth);
      const h = Math.round(el.clientHeight);
      setSize((old) => (w === 0 || h === 0 ? (old ?? USUAL) : old?.w === w && old.h === h ? old : { w, h }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [ref]);
  return size;
}

const GLIDE_MS = 420;

/** Glide a list of numbers to their new values. Snaps when a finger is down or motion is reduced. */
export function useGlide(target: readonly number[]): readonly number[] {
  const live = useContext(LiveContext);
  const [shown, setShown] = useState<readonly number[]>(target);
  const now = useRef<readonly number[]>(target);
  const key = target.join("|");
  const reduced = typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const goal = key === "" ? [] : key.split("|").map(Number);
    const from = now.current;
    const still =
      live || from.length !== goal.length || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const put = (next: readonly number[]) => {
      now.current = next;
      setShown(next);
    };
    if (still) {
      now.current = goal;
      frame = requestAnimationFrame(() => put(goal));
      return () => cancelAnimationFrame(frame);
    }
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / GLIDE_MS));
      const ease = 1 - (1 - p) ** 3;
      put(from.map((a, i) => a + (goal[i] - a) * ease));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [key, live]);
  return live || reduced || shown.length !== target.length ? target : shown;
}

export const toneClass = (tone: ToneRule | null | undefined, value = 0): string =>
  `t-${tone === "auto" ? (value < 0 ? "red" : "green") : (tone ?? "blue")}`;

export const total = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0);

export const box = (left: number, top: number, width: number, height: number) => ({ left, top, width: Math.max(0, width), height: Math.max(0, height) });

/** The smallest amount a number format can print, so an axis never shows 13%, 10%, 8% for steps of 2.5%. */
export function finest(format: string): number {
  const fmt = format.replace("+", "");
  const places = Number(/\d$/.exec(fmt)?.[0] ?? (fmt.startsWith("x") ? 1 : 0));
  return 10 ** -(places + (fmt.startsWith("%") ? 2 : 0));
}

/** Three to six round tick values covering a range, a whole number of `unit` apart. */
export function ticks(lo: number, hi: number, want = 4, unit = 0): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || !Number.isFinite(hi - lo) || !(hi > lo)) {
    return Number.isFinite(lo) ? [lo] : [0];
  }
  const count = Number.isFinite(want) && want > 0 ? want : 4;
  const raw = (hi - lo) / count;
  if (!Number.isFinite(raw) || raw <= 0) return [lo];
  const mag = 10 ** Math.floor(Math.log10(raw));
  const safeUnit = Number.isFinite(unit) && unit > 0 ? unit : 0;
  const even = (s: number) => safeUnit === 0 || (s >= safeUnit * 0.999 && Math.abs(s / safeUnit - Math.round(s / safeUnit)) < 1e-6);
  const step = [1, 2, 2.5, 5, 10, 20].map((k) => k * mag).find((s) => Number.isFinite(s) && s >= raw * 0.999 && even(s)) ?? Math.max(raw, safeUnit);
  if (!Number.isFinite(step) || step <= 0) return [lo];
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6 && out.length < 24; v += step) {
    if (!Number.isFinite(v)) break;
    out.push(Number(v.toPrecision(12)));
    if (v + step === v) break;
  }
  return out.length ? out : [lo];
}

export function Label({ x, y, w, align = "center", className = "sc-label", style, children }: {
  x: number; y: number; w: number; align?: "left" | "center" | "right"; className?: string; style?: CSSProperties; children: ReactNode;
}) {
  const left = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
  return (
    <div className={className} style={{ left, top: y, width: w, textAlign: align, ...style }}>
      {typeof children === "string" ? together(children) : children}
    </div>
  );
}

/** A pill kept fully inside the picture. `heard` is what only a screen reader adds to its words. */
export function Pill({ x, y, w, tone, wrapAt, heard, children }: { x: number; y: number; w: number; tone?: Tone; wrapAt?: number; heard?: string; children: string }) {
  const half = Math.min(wrapAt ?? Infinity, pillWidth(children) - 4) / 2;
  return <div className={`sc-pill ${tone ? toneClass(tone) : ""}`} data-wraps={wrapAt !== undefined} style={{ left: clamp(x, half + 1, w - half - 1), top: y, maxWidth: wrapAt }}>{together(children)}{heard ? <span className="sr-only">{heard}</span> : null}</div>;
}

/** Turn **bold** marks into strong text. */
export function Rich({ text }: { text: string }) {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) =>
    i % 2 ? <strong key={i}>{part}</strong> : <Fragment key={i}>{part}</Fragment>,
  );
}
