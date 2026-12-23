"use client";

// A steady scale: the picture must not rescale itself while the learner is comparing before and after.

import { createContext, useContext, useMemo } from "react";
import type { Scene } from "@/generated/lesson-steps";
import { readScene, type Positions, type SceneReader } from "@/lib/scene/state";
import type { Write } from "@/lib/scene/text";

/** The picture at its start position, then at the ends of every control. */
export const SamplesContext = createContext<readonly SceneReader[]>([]);

export function sampleScene(scene: Scene, write?: Write): SceneReader[] {
  let spots: Positions[] = [{}];
  for (const c of scene.controls ?? []) {
    const values: Array<number | string | boolean> =
      c.type === "slider" ? [c.start, c.min, c.max]
      : c.type === "switch" ? [Boolean(c.start), !c.start]
      : [c.start, ...c.options.map((o) => o.value).filter((v) => v !== c.start)];
    spots = values.flatMap((v) => spots.map((s) => ({ ...s, [c.id]: v })));
  }
  return spots.slice(0, 24).map((s) => readScene(scene, s, write));
}

/**
 * What `get` finds at the ends of every control and right now, for whatever has to keep its size while the learner drags.
 * The ends are worked out once for each size of the picture.
 */
export function useReach<T>(r: SceneReader, get: (s: SceneReader) => readonly T[], w = 0, h = 0): T[] {
  const samples = useContext(SamplesContext);
  // The getter is derived from the view, which never changes for one scene.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ends = useMemo(() => samples.flatMap(get), [samples, w, h]);
  return [...ends, ...get(r)];
}

/** Largest and smallest value to draw. Extremes may grow the scale to 2.2 times the opening view, then it follows. */
export function useDomain(get: (r: SceneReader) => number[], now: readonly number[]): { lo: number; hi: number } {
  const samples = useContext(SamplesContext);
  const base = useMemo(() => {
    const start = samples[0] ? get(samples[0]) : [];
    const all = samples.flatMap(get);
    const hi0 = Math.max(0, ...start);
    const lo0 = Math.min(0, ...start);
    const span = hi0 - lo0 || Math.max(1, ...all.map(Math.abs));
    return { hi: Math.min(Math.max(0, ...all), hi0 + span * 1.2), lo: Math.max(Math.min(0, ...all), lo0 - span * 1.2) };
    // The getter is derived from the view, which never changes for one scene.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [samples]);
  const hi = Math.max(base.hi, ...now);
  const lo = Math.min(base.lo, ...now);
  return hi === lo ? { lo, hi: lo + 1 } : { lo, hi };
}
