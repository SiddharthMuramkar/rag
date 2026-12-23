"use client";

// The top of the lesson list: one obvious way to carry on. It reads differently to someone new, someone halfway through
// a lesson, someone between two and someone who has finished, and always leads to a page that opens.

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState, type ReactNode } from "react";
import { LAB_TITLES, LESSONS } from "@/copy/lessons";
import type { StepNumber } from "@/generated/lesson-steps";
import { FIRST_LESSON_ID, lessonHref, PROGRESS_HREF, testHref } from "@/lib/links";
import { labHref } from "@/lib/curriculum/practiceLabs";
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
  if (settled !== progress && ((lesson !== undefined && recall !== undefined) || waited)) setSettled(progress);
  return settled;
}

/** The three bars from the top of a lesson, filled as far as they've got. */
function StepBars({ at }: { at: StepNumber | 0 }) {
  return <span className="now-steps" aria-hidden="true">{[1, 2, 3].map((n) => <i key={n} data-at={n === at ? "here" : n < at ? "done" : "later"} />)}</span>;
}

function GoLabel({ children }: { children: string }) {
  const opening = useOpening();
  return <>{opening ? LESSONS.opening : children}{opening ? <i className="lessons-wait" aria-hidden="true" /> : <ArrowRight size={19} aria-hidden="true" />}</>;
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
    <section className="now" aria-labelledby={id}>
      <div className="now-words">
        {above}
        <h2 id={id} className="pl-title">{title}</h2>
        {children}
        <LessonLink href={href} className="pl-go" data-ready="true" aria-describedby={id} eager><GoLabel>{action}</GoLabel></LessonLink>
        {below}
      </div>
      <div className="now-picture">{picture}</div>
    </section>
  );
}

function Waiting() {
  return (
    <section className="now" aria-busy="true">
      <p className="sr-only" role="status">{LESSONS.finding}</p>
      <div className="now-words" aria-hidden="true">
        <p className="now-name"><i className="now-blank" style={{ width: "11em" }} /></p>
        <p className="now-time"><i className="now-blank" style={{ width: "15em" }} /></p>
        <p className="pl-title"><i className="now-blank" style={{ width: "88%" }} /><i className="now-blank" style={{ width: "62%" }} /></p>
        <i className="now-blank now-blank-go" />
        <p className="now-aside">{[96, 88, 64].map((w) => <i key={w} className="now-blank" style={{ width: `${w}%` }} />)}</p>
      </div>
      <div className="now-picture" />
    </section>
  );
}

function Hello() {
  const lesson = useLesson(FIRST_LESSON_ID);
  return (
    <Front title={LESSONS.hello} href={lessonHref(FIRST_LESSON_ID)} action={LESSONS.start} picture={lesson ? <LessonPicture scene={lesson.steps[0].scene} /> : null}>
      <p className="pl-text">{LESSONS.helloText}</p>
      <p className="now-time"><StepBars at={0} />{LESSONS.threeSteps}</p>
    </Front>
  );
}

function HalfTest({ progress }: { progress: Progress }) {
  if (!progress.halfTest) return null;
  const { lesson, test } = progress.halfTest;
  return <p className="now-aside">{LESSONS.halfTest(LESSON_TITLES.get(lesson) ?? "")} <Link href={testHref(test)}>{LESSONS.finishTest}</Link></p>;
}

/** Once the lesson before it is done, a practice lab is worth a mention. It never takes the place of the next lesson. */
function Practice({ progress }: { progress: Progress }) {
  const lab = practiceNow(progress);
  return lab ? <p className="now-aside">{LESSONS.practiceFirst} <Link href={labHref(lab.id)}>{LAB_TITLES[lab.id]}</Link></p> : null;
}

function LessonNow({ id, progress }: { id: string; progress: Progress }) {
  const lesson = useLesson(id);
  const last = useLesson(progress.done[0] ?? null);
  const memory = useLessonMemory(id);
  const reached = progress.steps[id];
  // The lesson opens where this device left it, or else at the furthest step the backend knows. Say the same here.
  const place = memory && memory.place > 1 ? memory.place : (reached ?? 1);
  const step = Math.min(place, 3) as StepNumber;
  const begun = reached !== undefined || (memory !== null && (memory.place > 1 || Object.keys(memory.answers).length > 0));
  if (!begun && id === FIRST_LESSON_ID && progress.done.length === 0) return <Hello />;
  const recall = begun ? (step > 1 ? { from: LESSONS.fromStep(step - 1), goal: lesson?.steps[step - 2].goal } : null) : { from: LESSONS.fromLast, goal: last?.steps[2].goal };
  const name = LESSON_TITLES.get(id) ?? "";
  return (
    <Front
      above={<>
        {lesson ? <p className="now-name" data-course-content="">{name}</p> : null}
        <p className="now-time"><StepBars at={begun ? step : 0} />{begun ? LESSONS.stepsLeft(step) : LESSONS.threeSteps}</p>
      </>}
      title={lesson?.steps[step - 1].title ?? name}
      href={lessonHref(id)}
      action={begun ? LESSONS.carryOn : LESSONS.startNext}
      below={<>
        {recall?.goal ? <p className="now-aside"><b>{recall.from}</b> {recall.goal}</p> : null}
        {begun ? null : <Practice progress={progress} />}
        <HalfTest progress={progress} />
      </>}
      picture={lesson ? <LessonPicture key={`${id}:${step}`} scene={lesson.steps[step - 1].scene} positions={memory?.positions[`${step}`]} /> : null}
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
    <Front title={LESSONS.allDone} href={PROGRESS_HREF} action={LESSONS.seeProgress} below={<HalfTest progress={progress} />} picture={<LastPicture progress={progress} />}>
      <p className="pl-text">{LESSONS.allDoneText(LESSON_ORDER.length)}</p>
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
