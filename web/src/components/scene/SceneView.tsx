"use client";

// One lesson picture: title, live drawing, takeaway sentence, and at most two controls.

import "./scene.css";
import "./views/views.css";
import { useCallback, useContext, useMemo, useRef, useState, type ComponentType, type CSSProperties } from "react";
import type { Scene, SceneKind } from "@/generated/lesson-steps";
import { Check } from "lucide-react";
import { readScene, takeaway, taskDone, type Positions, type SceneReader } from "@/lib/scene/state";
import { Controls } from "./Controls";
import { SamplesContext, sampleScene } from "./domain";
import { clamp, LiveContext, Rich, useSize, WriteContext, type ViewProps } from "./kit";
import { BarsPic, lyingHeight, mustLie } from "./views/bars";
import { BridgePic, TimelinePic } from "./views/blocks";
import { cardsHeight, CardsPic, layReceipt, ReceiptPic } from "./views/cards";
import { CurvePic, dotHeights, ScatterPic } from "./views/charts";
import { FlowPic } from "./views/flow";
import { GaugePic, TreePic } from "./views/paths";
import { PeoplePic } from "./views/people";
import { SortPic, sortHeight } from "./views/sort";
import { DotsPic, HillPic, MapPic } from "./views/spread";
import { TowersPic } from "./views/towers";

const VIEWS = {
  bars: BarsPic, bridge: BridgePic, towers: TowersPic, timeline: TimelinePic,
  curve: CurvePic, scatter: ScatterPic, hill: HillPic, dots: DotsPic, map: MapPic,
  people: PeoplePic, flow: FlowPic, cards: CardsPic, receipt: ReceiptPic, gauge: GaugePic, tree: TreePic, sort: SortPic,
} as unknown as Record<SceneKind, ComponentType<ViewProps<unknown>>>;

/** Views taller than the usual canvas on a phone, where labels need the room. */
const TALL: Partial<Record<SceneKind, number>> = { tree: 270, flow: 304, bridge: 280 };
/** Width of the drawing on most phones, for working out how tall it has to be. */
const PHONE = 330;

function phoneHeight({ view }: Scene, states: readonly SceneReader[]): number {
  if (view.kind === "receipt") { const { lines, tall } = layReceipt(view, states[0], PHONE, Infinity); return 64 + tall + lines.length * 8; }
  if (view.kind === "cards") return Math.max(236, cardsHeight(view, states, PHONE));
  if (view.kind === "towers") return 208 + Math.max(...view.towers.map((t) => t.parts.length)) * 17;
  if (view.kind === "bars") return Math.max(view.groups?.length ? 268 : 236, states.some((s) => mustLie(view, s, PHONE)) ? lyingHeight(view) : 0);
  if (view.kind === "curve") return 236 + (view.lines.length > 2 ? 22 : 0) + (view.dots?.length ? 6 + Math.round(clamp(Math.max(...states.flatMap((s) => dotHeights(view, s))) - 0.6, 0, 0.2) * 90) : 0);
  if (view.kind === "sort") return sortHeight(view);
  if (view.kind === "people") return view.groups.length > 2 ? 308 : 270;
  if (view.kind === "timeline") return view.total_label ? 258 : 236;
  return TALL[view.kind] ?? 236;
}

export interface SceneViewProps {
  scene: Scene;
  /** Starting or restored control positions. */
  positions?: Positions;
  onPositions?: (next: Positions) => void;
  /** Shown briefly when the tutor moved a control. */
  movedNote?: string | null;
  /** Pictures brought into a chat reply leave out the thing to try. */
  bare?: boolean;
}

export function SceneView({ scene, positions, onPositions, movedNote = null, bare = false }: SceneViewProps) {
  const [own, setOwn] = useState<Positions>(positions ?? {});
  const at = onPositions ? (positions ?? own) : own;
  const [live, setLive] = useState(false);
  const canvas = useRef<HTMLDivElement>(null);
  const size = useSize(canvas);
  const write = useContext(WriteContext);
  const samples = useMemo(() => sampleScene(scene, write), [scene, write]);
  const r = useMemo(() => readScene(scene, at, write), [scene, at, write]);
  const said = takeaway(scene, r);
  const reached = taskDone(scene, r);
  const [tried, setTried] = useState(reached);
  if (reached && !tried) setTried(true);
  // Screen readers hear the updated takeaway once, after a slider or drag rests.
  const [settled, setSettled] = useState({ scene, said, spoken: "" });
  if (settled.scene !== scene) {
    if (live) setLive(false);
    setSettled({ scene, said, spoken: "" });
  } else if (!live && settled.said !== said) {
    setSettled({ scene, said, spoken: said.replaceAll("**", "") });
  }
  const View = VIEWS[scene.view.kind];
  const phone = useMemo(() => phoneHeight(scene, samples), [scene, samples]);
  // On a big screen the whole drawing grows, words included. Without this, a large picture would be small type in a lot of space.
  const zoom = size ? clamp(Math.min(size.w / 560, size.h / 340), 1, 1.4) : 1;
  const onSet = useCallback(
    (id: string, value: number | string | boolean, isLive = false) => {
      setLive(isLive);
      const next = { ...at, [id]: value };
      setOwn(next);
      onPositions?.(next);
    },
    [at, onPositions],
  );
  return (
    <figure className="scene" data-kind={scene.view.kind} aria-label={scene.title} style={{ "--phone-h": `${phone}px` } as CSSProperties}>
      {movedNote ? <div className="scene-moved" role="status">{movedNote}</div> : null}
      <div className="scene-head"><h3 className="scene-title">{scene.title}</h3></div>
      <LiveContext.Provider value={live}>
        <SamplesContext.Provider value={samples}>
          <div ref={canvas} className="scene-canvas">
            {size ? (
              <div className="sc-zoom" style={{ width: size.w / zoom, height: size.h / zoom, transform: zoom > 1 ? `scale(${zoom})` : undefined }}>
                <View view={scene.view} r={r} w={size.w / zoom} h={size.h / zoom} onSet={onSet} />
              </div>
            ) : (
              // The page arrives before it can measure itself, so it carries a narrow and a wide drawing and CSS shows the one that fits.
              <div className="scene-first">
                <div data-fit="narrow"><View view={scene.view} r={r} w={338} h={phone} onSet={onSet} /></div>
                <div data-fit="wide"><View view={scene.view} r={r} w={560} h={300} onSet={onSet} /></div>
              </div>
            )}
          </div>
        </SamplesContext.Provider>
      </LiveContext.Provider>
      <figcaption className="scene-say"><Rich text={said} /></figcaption>
      <span className="sr-only" aria-live="polite" aria-atomic="true">{settled.spoken}</span>
      <div className="scene-foot">
        {scene.task && !bare ? (
          <p className="scene-task" data-done={tried}>
            <i aria-hidden="true">{tried ? <Check size={13} strokeWidth={3.2} /> : null}</i>
            <span><b>Try it:</b> {scene.task.text}</span>
            {tried ? <span className="sr-only">Done</span> : null}
          </p>
        ) : null}
        <Controls scene={scene} r={r} onSet={onSet} />
      </div>
    </figure>
  );
}
