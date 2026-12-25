"use client";

// One line in the lesson list. An open one is a link styled as a Liquid Glass tile.
// A closed one says what comes first and offers to open them all.

import { Check, FlaskConical, Lock, LockOpen } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { LESSONS } from "@/copy/lessons";
import type { StepNumber } from "@/generated/lesson-steps";
import { cn } from "@/lib/cn";
import { markWords } from "@/lib/findLessons";
import { STEPS_PER_LESSON } from "@/lib/glassAdapters";
import { readWork, storedText } from "@/lib/lessonMemory";
import { LessonLink, useOpening } from "./LessonLink";
import type { ListInfo, Mark } from "./listInfo";

export interface LessonRowProps {
  id: string;
  title: string;
  href: string;
  info: ListInfo;
  /** A quiet word at the end of the line. The row they're on says so instead. */
  tag?: string;
  /** A quieter second line: what the professor calls it, or why a search found it. */
  line?: string;
  /** The words that were searched for. */
  words?: readonly string[];
  /** True when this row represents an optional practice lab. */
  isLab?: boolean;
}

const STEP_SLOTS = [1, 2, 3] as const;

function subscribeNoop(): () => void {
  return () => undefined;
}

function useLocalStep(id: string, enabled: boolean): { finished: boolean; step: StepNumber | null } {
  const raw = useSyncExternalStore(
    subscribeNoop,
    () => (enabled ? storedText(id) : null),
    () => null,
  );
  return useMemo(() => {
    if (!enabled) return { finished: false, step: null };
    const work = readWork(raw);
    if (!work) return { finished: false, step: null };
    if (work.place === 4) return { finished: true, step: null };
    const active = work.furthest > 1 || work.place > 1 || Object.keys(work.answers).length > 0;
    if (!active) return { finished: false, step: null };
    return {
      finished: false,
      step: Math.min(Math.max(work.place, work.furthest), STEPS_PER_LESSON) as StepNumber,
    };
  }, [enabled, raw]);
}

function MarkIcon({ mark, isLab }: { mark: Mark | null; isLab?: boolean }) {
  if (mark === "done") {
    return (
      <Check
        size={17}
        strokeWidth={2.4}
        role="img"
        aria-label={LESSONS.done}
        className="text-fin-cash-ink"
      />
    );
  }
  if (mark === "closed") {
    return (
      <Lock
        size={15}
        strokeWidth={2}
        role="img"
        aria-label={LESSONS.notOpen}
        className="text-[var(--faint)]"
      />
    );
  }
  if (isLab) {
    return <FlaskConical size={15} strokeWidth={2} aria-hidden="true" className="text-[var(--blue)]" />;
  }
  return mark === "here" || mark === "open" ? <i data-dot={mark} aria-hidden="true" /> : null;
}

function MiniSteps({ completed, step }: { completed: boolean; step: StepNumber | null }) {
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center gap-0.5">
      {STEP_SLOTS.map((slot) => {
        const state = completed
          ? "done"
          : step === null
            ? "idle"
            : slot < step
              ? "passed"
              : slot === step
                ? "here"
                : "idle";
        return (
          <i
            key={slot}
            className={cn(
              "block h-1 w-2.5 rounded-full",
              state === "done"
                ? "bg-fin-cash"
                : state === "here"
                  ? "bg-[var(--blue)]"
                  : state === "passed"
                    ? "bg-[var(--blue)]/55"
                    : "bg-[var(--glass-progress-track-bg)]",
            )}
          />
        );
      })}
    </span>
  );
}

function Marked({ text, words }: { text: string; words: readonly string[] }) {
  return words.length ? markWords(text, words).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text)) : text;
}

function Inside({
  id,
  title,
  tag,
  line,
  words = [],
  isLab = false,
  mark,
  info,
}: Omit<LessonRowProps, "href"> & { mark: Mark | null }) {
  const opening = useOpening();
  const local = useLocalStep(id, !isLab && mark !== "closed" && mark !== null);
  const completed = mark === "done" || local.finished;
  const last = opening ? LESSONS.opening : mark === "here" ? info.hereLabel : tag;
  const showSteps = !opening && !isLab && mark !== "closed" && (completed || local.step !== null);

  return (
    <>
      <span className="row-mark">
        {opening ? (
          <i className="lessons-wait" aria-hidden="true" />
        ) : (
          <MarkIcon mark={mark} isLab={isLab} />
        )}
      </span>
      <span className="row-text min-w-0" data-course-content="">
        <Marked text={title} words={words} />
        {line ? (
          <small>
            <Marked text={line} words={words} />
          </small>
        ) : null}
      </span>
      {last ? (
        <em
          className={cn(
            opening
              ? "inline-flex shrink-0 items-center"
              : mark === "here"
                ? "lg-glass-pill lg-glass-tint inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 py-0.5 !text-[12px] !font-semibold !leading-[1.35]"
                : isLab
                  ? "lg-glass-pill inline-flex shrink-0 items-center gap-1 whitespace-nowrap px-2.5 py-0.5 !text-[11.5px] !font-medium !leading-[1.35] !text-[var(--ink-2)]"
                  : "lg-glass-pill inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 py-0.5 !text-[12px] !font-medium !leading-[1.35] !text-[var(--muted)]",
          )}
        >
          {showSteps ? <MiniSteps completed={completed} step={local.step} /> : null}
          {last}
        </em>
      ) : showSteps ? (
        <em className="inline-flex shrink-0 items-center self-center" aria-hidden="true">
          <MiniSteps completed={completed} step={local.step} />
        </em>
      ) : null}
    </>
  );
}

export function LessonRow(props: LessonRowProps) {
  const { id, href, info, isLab = false } = props;
  const mark = info.markOf(id);
  const [asking, setAsking] = useState(false);
  const link = useRef<HTMLAnchorElement>(null);
  const opened = useRef(false);
  const why = useId();
  useEffect(() => {
    // They asked from this row, so once it opens, keep them on it.
    if (mark !== "closed" && opened.current) link.current?.focus();
    opened.current = false;
  }, [mark]);

  const rowSurfaceClass =
    mark === "here"
      ? "row lg-glass-tile-active relative !mx-0 !w-full !rounded-[12px] !bg-[var(--glass-tile-active-bg)] !border !border-[var(--glass-tile-active-border)] !pl-4 !pr-3 !py-2.5 before:pointer-events-none before:absolute before:inset-y-2 before:left-1.5 before:w-[3px] before:rounded-full before:bg-[var(--blue)]"
      : isLab && mark !== "closed"
        ? "row lg-glass-tile !mx-0 !w-full !rounded-[12px] !bg-[var(--glass-tile-bg)] !border !border-[var(--glass-tile-border)] !px-3 !py-2.5 hover:!border-[var(--blue)]/50 hover:!bg-[var(--glass-tile-hover)]"
        : isLab && mark === "closed"
          ? "row !mx-0 !w-full !rounded-[12px] !border !border-dashed !border-[var(--rule)] !bg-[var(--pane)]/60 !px-3 !py-2.5"
          : "row !mx-0 !w-full !rounded-[12px] !border !border-transparent !px-3 !py-2.5 hover:!border-[var(--glass-tile-border)] hover:!bg-[var(--glass-tile-hover)]";

  if (mark !== "closed") {
    return (
      <LessonLink
        ref={link}
        href={href}
        eager={mark === "here"}
        className={rowSurfaceClass}
        data-mark={mark ?? "unknown"}
        data-optional={isLab ? "true" : undefined}
      >
        <Inside {...props} mark={mark} />
      </LessonLink>
    );
  }

  const first = asking ? info.before(id) : null;
  return (
    <>
      <button
        type="button"
        className={rowSurfaceClass}
        data-mark="closed"
        data-optional={isLab ? "true" : undefined}
        aria-expanded={asking}
        aria-controls={why}
        onClick={() => setAsking((a) => !a)}
      >
        <Inside {...props} mark={mark} />
      </button>
      <div
        id={why}
        className="row-why lg-glass-tile mt-1 mb-1.5 rounded-[12px] !px-3.5 !py-3 sm:!pl-10"
        hidden={!asking}
      >
        {first ? (
          <p data-course-content="" className="!mb-2.5 !text-[13.5px] !leading-snug !text-[var(--ink-2)]">
            {LESSONS.opensAfter(first.title)}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          {first?.href ? (
            <LessonLink
              className="lg-btn-glass inline-flex min-h-9 items-center px-3.5 text-[13px] font-medium"
              href={first.href}
            >
              {LESSONS.goThere}
            </LessonLink>
          ) : null}
          <button
            type="button"
            className="lg-btn-glass inline-flex min-h-9 items-center gap-1.5 px-3.5 text-[13px] font-medium"
            disabled={info.openAll.busy}
            onClick={() => {
              opened.current = true;
              info.openAll.toggle();
            }}
          >
            <LockOpen aria-hidden="true" className="size-3.5" />
            <span>{info.openAll.busy ? LESSONS.opening : LESSONS.openAll}</span>
          </button>
        </div>
        {info.openAll.error ? <p role="alert">{info.openAll.error}</p> : null}
      </div>
    </>
  );
}
