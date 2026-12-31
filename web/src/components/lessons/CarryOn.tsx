"use client";

// The top of the lesson list: one obvious Liquid Glass hero card to carry on. It reads differently to someone new,
// someone halfway through a lesson, someone between two and someone who has finished, and always leads to a page that opens.

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState, type ReactNode } from "react";
import { LAB_TITLES, LESSONS } from "@/copy/lessons";
import type { StepNumber } from "@/generated/lesson-steps";
import { cn } from "@/lib/cn";
import { labHref } from "@/lib/curriculum/practiceLabs";
import { FIRST_LESSON_ID, lessonHref, NOTEBOOK_REVIEW_HREF, testHref } from "@/lib/links";
import { LESSON_ORDER, practiceNow, whereNext, type Progress } from "@/lib/progress";
import { LessonLink, useOpening } from "./LessonLink";
import { LessonPicture } from "./LessonPicture";
import { LESSON_TITLES } from "./listInfo";
import { useLesson, useLessonMemory } from "./useLesson";
import type { ProgressView } from "./useProgress";

/** How long to look for someone's place before saying hello instead. */
const PATIENCE_MS = 1000;
/** How long to wait for the files behind new progress before showing it without them. Ends before the hello would start. */
const FILES_MS = 900;

/** True once this much time has passed since `what` last changed. */
function useWaited(what: string, ms: number): boolean {
  const [over, setOver] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setOver(what), ms);
    return () => clearTimeout(t);
  }, [what, ms]);
  return over === what;
}

/** Progress, held back until the lessons it leads to are here, so the top of the page changes once and not in pieces. */
function useSettled(progress: Progress | null): Progress | null {
  const next = progress ? whereNext(progress) : null;
  const last = progress?.done[0] ?? null;
  const [lesson, recall] = [useLesson(next), useLesson(last)];
  const waited = useWaited(`${next} ${last}`, FILES_MS);
  const [settled, setSettled] = useState(progress);
  if (settled !== progress && ((lesson !== undefined && recall !== undefined) || waited)) {
    setSettled(progress);
  }
  return settled;
}

/** The three bars from the top of a lesson, filled as far as they've got. */
function StepBars({ at }: { at: StepNumber | 0 }) {
  return (
    <span className="now-steps inline-flex shrink-0 items-center gap-1.5" aria-hidden="true">
      {[1, 2, 3].map((n) => (
        <i
          key={n}
          data-at={n === at ? "here" : n < at ? "done" : "later"}
          className={cn(
            "block h-[5px] w-7 rounded-full transition-colors",
            n === at
              ? "bg-[var(--blue)] shadow-[0_0_8px_-1px_color-mix(in_srgb,var(--blue)_60%,transparent)]"
              : n < at
                ? "bg-[color-mix(in_srgb,var(--blue)_48%,transparent)]"
                : "lg-glass-progress-track",
          )}
        />
      ))}
    </span>
  );
}

function GoLabel({ children }: { children: string }) {
  const opening = useOpening();
  return (
    <>
      <span>{opening ? LESSONS.opening : children}</span>
      {opening ? (
        <i
          className="lessons-wait inline-block size-2.5 shrink-0 animate-pulse rounded-full bg-current motion-reduce:animate-none"
          aria-hidden="true"
        />
      ) : (
        <ArrowRight className="size-[18px] shrink-0" aria-hidden="true" />
      )}
    </>
  );
}

interface FrontProps {
  /** The lesson's name, and how far through it they are. */
  above?: ReactNode;
  title: string;
  children?: ReactNode;
  href: string;
  action: string;
  /** Quieter things under the button. */
  below?: ReactNode;
  picture: ReactNode;
}

function Front({ above, title, children, href, action, below, picture }: FrontProps) {
  const id = useId();
  return (
    <section
      className="now lg-glass-card relative grid grid-cols-1 items-center gap-7 overflow-hidden rounded-[22px] p-6 sm:p-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-10"
      aria-labelledby={id}
    >
      {/* Subtle ambient Liquid Glass glow matching the hero journey surface */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-55 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, color-mix(in srgb, var(--blue) 22%, transparent) 0%, color-mix(in srgb, var(--fin-cash) 12%, transparent) 55%, transparent 75%)",
        }}
      />
      <div className="now-words relative min-w-0">
        {above}
        <h2
          id={id}
          className="pl-title font-display text-[28px] font-semibold leading-[1.12] tracking-[-0.03em] text-[var(--ink)] sm:text-[34px]"
        >
          {title}
        </h2>
        {children}
        <LessonLink
          href={href}
          className="pl-go lg-btn-primary mt-6 inline-flex min-h-[48px] max-w-full items-center justify-center gap-2.5 px-6 py-2.5 text-[15.5px] font-medium leading-snug tracking-[-0.012em]"
          data-ready="true"
          aria-describedby={id}
          eager
        >
          <GoLabel>{action}</GoLabel>
        </LessonLink>
        {below}
      </div>
      <div className="now-picture lg-glass-tile relative h-[380px] overflow-hidden rounded-[20px] sm:h-[436px] [&_.now-scene]:h-full [&_.scene]:h-full [&_.scene-canvas]:h-auto [&_.scene-canvas]:min-h-0 [&_.scene-canvas]:flex-1 [&_.scene-foot]:hidden">
        {picture}
      </div>
    </section>
  );
}

function Waiting() {
  return (
    <section
      className="now lg-glass-card relative grid grid-cols-1 items-center gap-7 overflow-hidden rounded-[22px] p-6 sm:p-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-10"
      aria-busy="true"
    >
      <p className="sr-only" role="status">
        {LESSONS.finding}
      </p>
      <div className="now-words relative flex min-w-0 flex-col gap-3" aria-hidden="true">
        <p className="now-name">
          <i
            className="now-blank block h-3.5 animate-pulse rounded-full bg-[var(--rule)]/80 motion-reduce:animate-none"
            style={{ width: "11em" }}
          />
        </p>
        <p className="now-time">
          <i
            className="now-blank block h-3.5 animate-pulse rounded-full bg-[var(--rule)]/70 motion-reduce:animate-none"
            style={{ width: "15em" }}
          />
        </p>
        <p className="pl-title flex flex-col gap-2">
          <i
            className="now-blank block h-7 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none"
            style={{ width: "88%" }}
          />
          <i
            className="now-blank block h-7 animate-pulse rounded-full bg-[var(--rule)]/85 motion-reduce:animate-none"
            style={{ width: "62%" }}
          />
        </p>
        <i className="now-blank now-blank-go block h-[48px] w-44 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
        <p className="now-aside flex flex-col gap-2">
          {[96, 88, 64].map((w) => (
            <i
              key={w}
              className="now-blank block h-3 animate-pulse rounded-full bg-[var(--rule)]/60 motion-reduce:animate-none"
              style={{ width: `${w}%` }}
            />
          ))}
        </p>
      </div>
      <div className="now-picture lg-glass-tile h-[380px] animate-pulse rounded-[20px] motion-reduce:animate-none sm:h-[436px]" />
    </section>
  );
}

function Hello() {
  const lesson = useLesson(FIRST_LESSON_ID);
  return (
    <Front
      title={LESSONS.hello}
      href={lessonHref(FIRST_LESSON_ID)}
      action={LESSONS.start}
      picture={lesson ? <LessonPicture scene={lesson.steps[0].scene} /> : null}
    >
      <p className="pl-text mt-3.5 text-[15.5px] leading-relaxed text-[var(--ink-2)]">
        {LESSONS.helloText}
      </p>
      <p className="now-time mt-4 flex items-center gap-2.5 text-[13.5px] leading-snug text-[var(--muted)]">
        <StepBars at={0} />
        {LESSONS.threeSteps}
      </p>
    </Front>
  );
}

const ASIDE_LINK_CLASS =
  "relative z-10 font-semibold text-[var(--blue-deep)] underline decoration-[color-mix(in_srgb,var(--blue)_45%,transparent)] underline-offset-[3px] transition-colors hover:text-[var(--blue)]";

function HalfTest({ progress }: { progress: Progress }) {
  if (!progress.halfTest) return null;
  const { lesson, test } = progress.halfTest;
  return (
    <p className="now-aside lg-glass-tile mt-3.5 max-w-[46ch] rounded-[14px] px-3.5 py-2.5 text-[14px] leading-relaxed text-[var(--ink-2)]">
      {LESSONS.halfTest(LESSON_TITLES.get(lesson) ?? "")}{" "}
      <Link href={testHref(test)} className={ASIDE_LINK_CLASS}>
        {LESSONS.finishTest}
      </Link>
    </p>
  );
}

/** Once the lesson before it is done, a practice lab is worth a mention. It never takes the place of the next lesson. */
function Practice({ progress }: { progress: Progress }) {
  const lab = practiceNow(progress);
  return lab ? (
    <p className="now-aside lg-glass-tile mt-3.5 max-w-[46ch] rounded-[14px] px-3.5 py-2.5 text-[14px] leading-relaxed text-[var(--ink-2)]">
      {LESSONS.practiceFirst}{" "}
      <Link href={labHref(lab.id)} className={ASIDE_LINK_CLASS}>
        {LAB_TITLES[lab.id]}
      </Link>
    </p>
  ) : null;
}

function LessonNow({ id, progress }: { id: string; progress: Progress }) {
  const lesson = useLesson(id);
  const last = useLesson(progress.done[0] ?? null);
  const memory = useLessonMemory(id);
  const reached = progress.steps[id];
  // The lesson opens where this device left it, or else at the furthest step the backend knows. Say the same here.
  const place = memory && memory.place > 1 ? memory.place : (reached ?? 1);
  const step = Math.min(place, 3) as StepNumber;
  const begun =
    reached !== undefined ||
    (memory !== null && (memory.place > 1 || Object.keys(memory.answers).length > 0));
  if (!begun && id === FIRST_LESSON_ID && progress.done.length === 0) return <Hello />;
  const recall = begun
    ? step > 1
      ? { from: LESSONS.fromStep(step - 1), goal: lesson?.steps[step - 2].goal }
      : null
    : { from: LESSONS.fromLast, goal: last?.steps[2].goal };
  const name = LESSON_TITLES.get(id) ?? "";
  return (
    <Front
      above={
        <>
          {lesson ? (
            <p
              className="now-name text-[14px] font-semibold tracking-[-0.01em] text-[var(--ink-2)]"
              data-course-content=""
            >
              {name}
            </p>
          ) : null}
          <p className="now-time mt-2 flex items-center gap-2.5 text-[13.5px] leading-snug text-[var(--muted)]">
            <StepBars at={begun ? step : 0} />
            {begun ? LESSONS.stepsLeft(step) : LESSONS.threeSteps}
          </p>
        </>
      }
      title={lesson?.steps[step - 1].title ?? name}
      href={lessonHref(id)}
      action={begun ? LESSONS.carryOn : LESSONS.startNext}
      below={
        <>
          {recall?.goal ? (
            <p className="now-aside mt-5 max-w-[46ch] text-[14.5px] leading-relaxed text-[var(--muted)]">
              <b className="font-semibold text-[var(--ink-2)]">{recall.from}</b> {recall.goal}
            </p>
          ) : null}
          {begun ? null : <Practice progress={progress} />}
          <HalfTest progress={progress} />
        </>
      }
      picture={
        lesson ? (
          <LessonPicture
            key={`${id}:${step}`}
            scene={lesson.steps[step - 1].scene}
            positions={memory?.positions[`${step}`]}
          />
        ) : null
      }
    />
  );
}

/** The picture they saw last, for the moments when there is no next lesson to show one from. */
function LastPicture({ progress }: { progress: Progress }) {
  const lesson = useLesson(progress.done[0] ?? null);
  return lesson ? <LessonPicture scene={lesson.steps[2].scene} /> : null;
}

function Finished({ progress }: { progress: Progress }) {
  return (
    <Front
      title={LESSONS.allDone}
      href={NOTEBOOK_REVIEW_HREF}
      action={LESSONS.seeProgress}
      below={<HalfTest progress={progress} />}
      picture={<LastPicture progress={progress} />}
    >
      <p className="pl-text mt-3.5 text-[15.5px] leading-relaxed text-[var(--ink-2)]">
        {LESSONS.allDoneText(LESSON_ORDER.length)}
      </p>
    </Front>
  );
}

export function CarryOn({ progress: latest, contact }: Pick<ProgressView, "progress" | "contact">) {
  const progress = useSettled(latest);
  const patient = !useWaited("", PATIENCE_MS);
  if (!progress) {
    const signedOutJustNow = contact === "known" && !latest;
    const onItsWay = patient && (latest !== null || contact === "asking");
    return signedOutJustNow || onItsWay ? <Waiting /> : <Hello />;
  }
  const next = whereNext(progress);
  return next ? <LessonNow id={next} progress={progress} /> : <Finished progress={progress} />;
}
