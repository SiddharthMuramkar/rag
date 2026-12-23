"use client";

// The one or two things a learner can change in a picture.

import { useId, type CSSProperties } from "react";
import type { Scene, SceneControl } from "@/generated/lesson-steps";
import type { SceneReader } from "@/lib/scene/state";

interface ControlProps {
  control: SceneControl;
  r: SceneReader;
  onSet: (id: string, value: number | string | boolean, live?: boolean) => void;
}

function OneControl({ control: c, r, onSet }: ControlProps) {
  const id = useId();
  const now = r.scope[c.id];
  if (c.type === "slider") {
    const value = Number(now);
    // A slider with chosen stops moves from one to the next, however far apart their values are.
    const stops = c.stops?.length ? c.stops : null;
    const [lo, hi, step, at] = stops ? [0, stops.length - 1, 1, stops.indexOf(value)] : [c.min, c.max, c.step, value];
    const from = (raw: string) => (stops ? stops[Number(raw)] : Number(raw));
    const fill = `${((at - lo) / (hi - lo || 1)) * 100}%`;
    const said = r.write(value, c.fmt);
    return (
      <div className="sc-slider">
        <label htmlFor={id}>{c.label}</label>
        <output htmlFor={id}>{said}</output>
        <input
          id={id} className="sc-range" type="range" min={lo} max={hi} step={step} value={at}
          aria-valuetext={said} style={{ "--fill": fill } as CSSProperties}
          onChange={(e) => onSet(c.id, from(e.target.value), true)}
          onPointerUp={() => onSet(c.id, value)} onKeyUp={() => onSet(c.id, value)} onBlur={() => onSet(c.id, value)}
        />
      </div>
    );
  }
  if (c.type === "switch") {
    return (
      <button type="button" role="switch" aria-checked={Boolean(now)} className="sc-switch" onClick={() => onSet(c.id, !now)}>
        <span>{c.label}</span>
        <i aria-hidden="true" />
      </button>
    );
  }
  return (
    <div role="radiogroup" aria-labelledby={id}>
      <div id={id} className="sc-legend">{c.label}</div>
      <div className="sc-pick">
        {c.options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={now === o.value} onClick={() => onSet(c.id, o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Controls({ scene, r, onSet }: { scene: Scene } & Omit<ControlProps, "control">) {
  const list = scene.controls ?? [];
  if (list.length === 0) return null;
  return (
    <div className="scene-controls">
      {list.map((c) => <OneControl key={c.id} control={c} r={r} onSet={onSet} />)}
    </div>
  );
}
