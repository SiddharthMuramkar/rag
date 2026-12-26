"use client";

// Every authored lesson picture on one page, for checking by eye.
// ?only=1_00_preview,1_01  picks lessons by prefix; ?at=start|low|done|high|0.25 moves every control; ?words=1 shows the step's text.
// A checking script may put unpublished lessons on window.__LESSONS__ before the page loads; those are shown instead.
// With ?live=1 the page stays open and shows whatever window.__show(lessons, at) hands it, without loading again.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthNavControl } from "@/components/auth/AuthNavControl";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { SceneView } from "@/components/scene/SceneView";
import { ALL_KINDS, loadView } from "@/components/scene/views";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import type { Scene, StepLesson } from "@/generated/lesson-steps";
import { LESSON_SLUGS, loadLesson } from "@/lib/lessons";
import { readScene, taskDone, type Positions } from "@/lib/scene/state";

const GALLERY_POSITIONS = ["start", "low", "done", "high"] as const;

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
  const [showWords, setShowWords] = useState(params.get("words") === "1");
  const columns = params.get("cols") === "3" ? "grid-cols-3" : "min-[900px]:grid-cols-3";
  const [lessons, setLessons] = useState<StepLesson[] | null>(null);
  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    window.__show = (next, at) => { setLessons(next); setShown((s) => ({ at, turn: s.turn + 1 })); };
    void Promise.all(ALL_KINDS.map(loadView)).then(() => {
      if (!cancelled) document.documentElement.dataset.galleryLive = "";
    });
    return () => {
      cancelled = true;
      delete window.__show;
    };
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

  const gallery = lessons ? (
    <div className="grid gap-8" data-gallery-ready={shown.turn} key={shown.turn}>
      {lessons.map((lesson) => (
        <section key={lesson.session_id}>
          <h2 className="mb-2 font-mono text-[13px] font-semibold tracking-[-0.01em] text-[var(--ink)]">
            {lesson.session_id.replace("session.", "")}
          </h2>
          <div className={`grid items-start gap-4 ${columns}`}>
            {lesson.steps.map((step) => (
              <div key={step.step} data-step={`${lesson.session_id}:${step.step}`}>
                <div className="min-[900px]:h-[560px]">
                  <SceneView scene={step.scene} positions={movedTo(step.scene, shown.at)} />
                </div>
                {showWords ? (
                  <article className="mt-3 space-y-2 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4 text-[14.5px] leading-snug text-[var(--ink)] shadow-sm">
                    <h3 className="font-display text-[17px] font-semibold text-[var(--ink)]">{step.title}</h3>
                    {step.opening.map((p) => (
                      <p key={p} className="text-[var(--ink-2)]">{p}</p>
                    ))}
                    <p className="font-semibold text-[var(--ink)]">{step.question.prompt}</p>
                    <ul className="list-disc space-y-1 pl-5 text-[var(--ink-2)]">
                      {step.question.choices.map((c) => (
                        <li key={c.text}>
                          {c.correct ? (
                            <span className="font-semibold text-[var(--fin-cash-ink)]">✓ </span>
                          ) : null}
                          <span className={c.correct ? "font-medium text-[var(--ink)]" : undefined}>
                            {c.text}
                          </span>{" "}
                          <i className="text-[var(--muted)]">{c.reply}</i>
                        </li>
                      ))}
                    </ul>
                    <p className="border-t border-[var(--rule)] pt-2 text-[13.5px] text-[var(--muted)]">
                      <span className="font-medium text-[var(--ink-2)]">Simpler:</span> {step.simpler}
                    </p>
                  </article>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  ) : null;

  if (live) {
    return (
      <main id="main-content" tabIndex={-1} className="min-h-dvh bg-[var(--canvas)] p-4 text-[var(--ink)] outline-none">
        {gallery}
      </main>
    );
  }

  const customPosition = !GALLERY_POSITIONS.includes(shown.at as (typeof GALLERY_POSITIONS)[number]);

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--canvas)] text-[var(--ink)]">
      <header className="lg-glass-bar sticky top-0 z-40 min-h-[56px] w-full">
        <div className="mx-auto flex min-h-[56px] w-full max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-2">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center">
              <DiversifiedLogo compact />
            </Link>
            <span className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-2)]">
              /dev/pictures
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="lg-btn-glass px-3 py-1 text-[12px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
            >
              Curriculum
            </Link>
            <Link
              href="/dev/retrieval"
              className="lg-btn-glass px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:text-[var(--ink)]"
            >
              /dev/retrieval
            </Link>
            <Link
              href="/dev/traces"
              className="lg-btn-glass px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:text-[var(--ink)]"
            >
              /dev/traces
            </Link>
            <Link
              href="/dev/lesson"
              className="lg-btn-glass px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:text-[var(--ink)]"
            >
              /dev/lesson
            </Link>
            <ThemeToggle />
            <AuthNavControl variant="header" />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-6 px-5 py-6 outline-none"
      >
        <div className="lg-glass-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
              Picture gallery
            </span>
            <code className="rounded border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[12px] text-[var(--ink)]">
              only={only}
            </code>
            <span className="font-mono text-[12px] tabular-nums text-[var(--ink-2)]">
              {lessons === null ? "Loading…" : `${lessons.length} ${lessons.length === 1 ? "lesson" : "lessons"}`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Control position"
              className="lg-glass-segment inline-flex items-center rounded-full p-0.5"
            >
              {GALLERY_POSITIONS.map((pos) => {
                const active = shown.at === pos;
                return (
                  <button
                    key={pos}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setShown((s) => ({ at: pos, turn: s.turn + 1 }))}
                    className={`rounded-full px-3 py-1 font-mono text-[11.5px] transition-colors ${
                      active
                        ? "lg-glass-segment-active font-semibold text-[var(--ink)]"
                        : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {pos}
                  </button>
                );
              })}
            </div>
            {customPosition ? (
              <span className="rounded-full border border-[var(--fin-equity-border)] bg-[var(--blue-wash)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--blue-deep)]">
                at={shown.at}
              </span>
            ) : null}
            <button
              type="button"
              aria-pressed={showWords}
              onClick={() => setShowWords((prev) => !prev)}
              className={`rounded-full border px-3 py-1 font-mono text-[11.5px] transition-colors ${
                showWords
                  ? "border-[var(--fin-equity-border)] bg-[var(--blue-wash)] font-semibold text-[var(--blue-deep)]"
                  : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
              }`}
            >
              {showWords ? "Words: on" : "Words: off"}
            </button>
          </div>
        </div>

        {lessons === null ? (
          <p className="font-mono text-[13px] text-[var(--ink-2)]">Loading authored pictures…</p>
        ) : lessons.length === 0 ? (
          <div className="lg-glass-card space-y-2 p-6 text-[13.5px] text-[var(--ink-2)]">
            <p className="font-semibold text-[var(--ink)]">
              No lessons matched <code className="font-mono">only={only}</code>.
            </p>
            <p>
              Try{" "}
              <Link
                href="/dev/pictures?only=1_"
                className="font-mono text-[var(--blue-deep)] underline underline-offset-2"
              >
                /dev/pictures?only=1_
              </Link>{" "}
              or pass another slug prefix via <code className="font-mono">?only=</code>.
            </p>
          </div>
        ) : (
          gallery
        )}
      </main>
    </div>
  );
}
