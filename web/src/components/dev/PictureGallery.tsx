"use client";

// Every authored lesson picture on one page, for checking by eye.
// ?only=1_00_preview,1_01  picks lessons by prefix; ?at=start|low|done|high|0.25 moves every control; ?words=1 shows the step's text.
// A checking script may put unpublished lessons on window.__LESSONS__ before the page loads; those are shown instead.
// With ?live=1 the page stays open and shows whatever window.__show(lessons, at) hands it, without loading again.

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { SceneView } from "@/components/scene/SceneView";
import type { Scene, StepLesson } from "@/generated/lesson-steps";
import { LESSON_SLUGS, loadLesson } from "@/lib/lessons";
import { readScene, taskDone, type Positions } from "@/lib/scene/state";

declare global {
  interface Window { __LESSONS__?: StepLesson[]; __show?: (lessons: StepLesson[], at: string) => void }
}

/** Every place one control can be, nearest to its start first. */
function places(c: NonNullable<Scene["controls"]>[number]): Array<{ far: number; value: number | string | boolean }> {
  if (c.type === "switch") return [{ far: 0, value: Boolean(c.start) }, { far: 0.5, value: !c.start }];
  if (c.type === "pick") return c.options.map((o, i) => ({ far: Math.abs(i - c.options.findIndex((x) => x.value === c.start)) / c.options.length, value: o.value }));
  const stops = c.stops ?? Array.from({ length: Math.round((c.max - c.min) / c.step) + 1 }, (_, k) => c.min + k * c.step);
  return stops.map((value) => ({ far: Math.abs(value - c.start) / (c.max - c.min || 1), value }));
}

/** The nearest position where the thing to try has been done, or null when there is nothing to try. */
function doneAt(scene: Scene): Positions | null {
  const all = (scene.controls ?? []).reduce<Array<{ far: number; at: Positions }>>(
    (rows, c) => rows.flatMap((r) => places(c).map((p) => ({ far: r.far + p.far, at: { ...r.at, [c.id]: p.value } }))),
    [{ far: 0, at: {} }],
  );
  return all.sort((a, b) => a.far - b.far).find((x) => taskDone(scene, readScene(scene, x.at)))?.at ?? null;
}

/** Every control the same share of the way along: "0.25" is a quarter of each slider and the matching option of each pick. */
function partWay(scene: Scene, share: number): Positions {
  const out: Positions = {};
  for (const c of scene.controls ?? []) {
    if (c.type === "slider") out[c.id] = c.stops ? c.stops[Math.round(share * (c.stops.length - 1))] : c.min + (c.max - c.min) * share;
    else if (c.type === "switch") out[c.id] = share >= 0.5;
    else out[c.id] = c.options[Math.min(c.options.length - 1, Math.floor(share * c.options.length))].value;
  }
  return out;
}

function movedTo(scene: Scene, at: string): Positions {
  if (at === "done") return doneAt(scene) ?? movedTo(scene, "low");
  if (/^[\d.]+$/.test(at)) return partWay(scene, Number(at));
  const out: Positions = {};
  for (const c of scene.controls ?? []) {
    // "high" is whichever end is further from the start, so the second picture always shows a real change.
    if (c.type === "slider") out[c.id] = at === "start" ? c.start : (at === "high") === c.max - c.start >= c.start - c.min ? c.max : c.min;
    else if (c.type === "switch") out[c.id] = at === "high" ? !c.start : Boolean(c.start);
    else out[c.id] = at === "high" ? c.options[c.options.length - 1].value : at === "low" ? c.options[Math.min(1, c.options.length - 1)].value : c.start;
  }
  return out;
}

export function PictureGallery() {
  const params = useSearchParams();
  const only = params.get("only") ?? "1_";
  const [shown, setShown] = useState({ at: params.get("at") ?? "start", turn: 0 });
  const live = params.get("live") === "1";
  const words = params.get("words") === "1";
  const columns = params.get("cols") === "3" ? "grid-cols-3" : "min-[900px]:grid-cols-3";
  const [lessons, setLessons] = useState<StepLesson[] | null>(null);
  useEffect(() => {
    if (!live) return;
    window.__show = (next, at) => { setLessons(next); setShown((s) => ({ at, turn: s.turn + 1 })); };
    document.documentElement.dataset.galleryLive = "";
    return () => { delete window.__show; };
  }, [live]);
  useEffect(() => {
    if (live) return;
    let mounted = true;
    const staged = window.__LESSONS__;
    if (staged) {
      const frame = requestAnimationFrame(() => setLessons(staged));
      return () => cancelAnimationFrame(frame);
    }
    const want = only.split(",").filter(Boolean);
    void Promise.all(LESSON_SLUGS.filter((s) => want.some((w) => s.startsWith(w))).map(loadLesson)).then((all) => {
      if (mounted) setLessons(all.filter((l) => l !== null));
    });
    return () => { mounted = false; };
  }, [live, only]);
  if (!lessons) return null;
  return (
    <div className="grid gap-8" data-gallery-ready={shown.turn} key={shown.turn}>
      {lessons.map((lesson) => (
        <section key={lesson.session_id}>
          <h2 className="mb-2 text-sm font-semibold">{lesson.session_id.replace("session.", "")}</h2>
          <div className={`grid items-start gap-4 ${columns}`}>
            {lesson.steps.map((step) => (
              <div key={step.step} data-step={`${lesson.session_id}:${step.step}`}>
                <div className="min-[900px]:h-[560px]"><SceneView scene={step.scene} positions={movedTo(step.scene, shown.at)} /></div>
                {words ? (
                  <div className="mt-3 space-y-2 text-[15px] leading-snug">
                    <h3 className="text-lg font-semibold">{step.title}</h3>
                    {step.opening.map((p) => <p key={p}>{p}</p>)}
                    <p className="font-semibold">{step.question.prompt}</p>
                    <ul className="list-disc pl-5">{step.question.choices.map((c) => <li key={c.text}>{c.correct ? "✓ " : ""}{c.text} <i>{c.reply}</i></li>)}</ul>
                    <p className="opacity-70">Simpler: {step.simpler}</p>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
