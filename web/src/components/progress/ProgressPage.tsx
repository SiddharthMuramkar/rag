"use client";

// What someone can do now, in the words of the lessons they've finished. No scores, no percentages, nothing to keep up.

import "@/components/look/look.css";
import "./progress.css";
import { Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LearnerHeader } from "@/components/chrome/LearnerHeader";
import { LessonLink, useOpening } from "@/components/lessons/LessonLink";
import { LESSON_TITLES } from "@/components/lessons/listInfo";
import { LostContact } from "@/components/lessons/LostContact";
import { useProgress, type ProgressView } from "@/components/lessons/useProgress";
import { HISTORY } from "@/copy/history";
import { LESSONS } from "@/copy/lessons";
import { PROGRESS } from "@/copy/progress";
import type { DecisionBriefsResponse, LegacyHistory, MasteryOverviewResponse } from "@/generated/api";
import type { StepNumber } from "@/generated/lesson-steps";
import { bffGet } from "@/lib/bff";
import { FIRST_LESSON_ID, HISTORY_HREF, lessonHref, PROGRESS_HREF, signInHref } from "@/lib/links";
import { companyName, labHref } from "@/lib/curriculum/practiceLabs";
import type { Outline } from "@/lib/findLessons";
import { loadOutline } from "@/lib/lessons";
import { whereNext, type Progress } from "@/lib/progress";
import { afterYouCan, goalsOf, learned, worthAnotherLook, type LearnedCourse } from "./abilities";
import { wasHereBefore } from "./earlier";

/** Lessons shown per course before the rest are folded away. */
const SHOWN = 4;
const SIGN_IN = signInHref(PROGRESS_HREF);

/** The goal of every step. Nothing here makes sense without it, so a dropped connection is tried again. */
function useOutline(): Outline | null {
  const [outline, setOutline] = useState<Outline | null>(null);
  useEffect(() => {
    let live = true;
    let again: ReturnType<typeof setTimeout> | undefined;
    const load = () => void loadOutline().then((o) => { if (live) setOutline(o); }, () => { if (live) again = setTimeout(load, 3000); });
    load();
    return () => {
      live = false;
      clearTimeout(again);
    };
  }, []);
  return outline;
}

interface Extras {
  due: MasteryOverviewResponse["due_for_refresh"];
  decisions: DecisionBriefsResponse["briefs"];
  /** They have results from before the course was rewritten. */
  older: boolean;
}

/** What's due for another look, what they decided in practice, and whether they were here before the course was
 *  rewritten. Null until all of it has been asked for, so it appears together and nothing moves twice. If one can't be
 *  had, the page says nothing about it. */
function useExtras(): Extras | null {
  const [extras, setExtras] = useState<Extras | null>(null);
  useEffect(() => {
    const control = new AbortController();
    const ask = <T,>(path: string) => bffGet<T>(path, { signal: control.signal }).catch(() => null);
    void Promise.all([ask<MasteryOverviewResponse>("/api/mastery"), ask<DecisionBriefsResponse>("/api/labs/briefs"), ask<LegacyHistory>("/api/course/history?limit=1")]).then(([mastery, saved, before]) => {
      if (control.signal.aborted) return;
      // Skipping a practice leaves a blank entry behind. That was no decision.
      const decisions = (saved?.briefs ?? []).filter((b) => !b.verdict.is_baseline_snapshot).reverse();
      setExtras({ due: mastery?.due_for_refresh ?? [], decisions, older: before !== null && wasHereBefore(before) });
    });
    return () => control.abort();
  }, []);
  return extras;
}

const outOfReach = ({ contact }: ProgressView): boolean => contact === "lost" || contact === "signedOut";
const stepHref = (id: string, step: number): string => `${lessonHref(id)}?step=${step}`;

function Goal({ goal }: { goal: string }) {
  const rest = afterYouCan(goal);
  return rest === null ? goal : <><i>You can</i> {rest}</>;
}

function Course({ group }: { group: LearnedCourse }) {
  const [all, setAll] = useState(false);
  const lessons = all ? group.lessons : group.lessons.slice(0, SHOWN);
  const rest = group.lessons.length - lessons.length;
  const added = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The button they pressed is gone, so they carry on from the first lesson it brought.
    if (all) added.current?.querySelector("a")?.focus();
  }, [all]);
  return (
    <section aria-label={group.course.title}>
      <h2 data-course-content="">{group.course.title}</h2>
      {lessons.map(({ id, goals }, n) => (
        <div key={id} ref={n === SHOWN ? added : undefined} className="can-lesson">
          <ul>{goals.map((g, i) => <li key={g}><LessonLink href={stepHref(id, i + 1)} className="can"><Goal goal={g} /></LessonLink></li>)}</ul>
          <p>{PROGRESS.from} <span data-course-content="">{LESSON_TITLES.get(id)}</span></p>
        </div>
      ))}
      {rest > 0 ? <button type="button" className="pl-chip" onClick={() => setAll(true)}>{PROGRESS.more(rest)}</button> : null}
    </section>
  );
}

function Decisions({ decisions }: Pick<Extras, "decisions">) {
  if (decisions.length === 0) return null;
  return (
    <>
      <h2>{PROGRESS.decided}</h2>
      <ul>
        {decisions.map((d) => (
          <li key={d.brief_id}>
            <Link href={labHref(d.lab_id, d.ticker)} className="can">{PROGRESS.decision(companyName(d.ticker), d.verdict.primary_call, d.verdict.secondary_call)}</Link>
            {d.falsifier ? <p>{PROGRESS.changeMind} <span data-course-content="">“{d.falsifier}”</span></p> : null}
          </li>
        ))}
      </ul>
    </>
  );
}

function AnotherLook({ ids, outline }: { ids: readonly string[]; outline: Outline }) {
  if (ids.length === 0) return null;
  return (
    <>
      <h2>{PROGRESS.again}</h2>
      <p>{PROGRESS.againText}</p>
      <ul>
        {ids.map((id) => {
          const rest = afterYouCan(goalsOf(id, outline)[0] ?? "");
          return <li key={id}><LessonLink href={stepHref(id, 1)} className="can">{rest ? PROGRESS.stillAsk(rest) : LESSON_TITLES.get(id)}</LessonLink></li>;
        })}
      </ul>
    </>
  );
}

function SoFar({ progress, outline }: { progress: Progress; outline: Outline }) {
  const extras = useExtras();
  // Before a first lesson is finished there may still be a practice they decided something in, or results from before.
  if (progress.done.length === 0 && !extras?.decisions.length && !extras?.older) return null;
  return (
    <aside className="so-far" aria-label={PROGRESS.soFar}>
      {progress.done.length > 0 ? <p>{PROGRESS.lessonsDone(progress.done.length)}{progress.testsTaken > 0 ? <><br />{PROGRESS.testsTaken(progress.testsTaken)}</> : null}</p> : null}
      {extras ? (
        <>
          <Decisions decisions={extras.decisions} />
          <AnotherLook ids={worthAnotherLook(progress, extras.due, outline)} outline={outline} />
          {extras.older ? <p><Link href={HISTORY_HREF}>{HISTORY.title}</Link></p> : null}
        </>
      ) : null}
    </aside>
  );
}

function StartLabel({ children }: { children: string }) {
  return useOpening() ? LESSONS.opening : children;
}

/** Nothing finished yet: the lines their first lesson will add, already half theirs if they're partway through. */
function FirstLines({ progress, outline }: { progress: Progress; outline: Outline }) {
  const id = whereNext(progress) ?? FIRST_LESSON_ID;
  const step: StepNumber | undefined = progress.steps[id];
  return (
    <div className="first-lines">
      <ul>
        {goalsOf(id, outline).map((g, i) => {
          const earned = step !== undefined && i + 1 < step;
          return <li key={g} data-earned={earned}><span>{earned ? <Check size={15} strokeWidth={3} role="img" aria-label={PROGRESS.earned} /> : null}</span><p><Goal goal={g} /></p></li>;
        })}
      </ul>
      <LessonLink href={lessonHref(id)} className="pl-go" data-ready="true" eager><StartLabel>{step ? LESSONS.carryOn : LESSONS.start}</StartLabel></LessonLink>
    </div>
  );
}

function Body({ view, outline }: { view: ProgressView; outline: Outline | null }) {
  const { progress, contact, retry } = view;
  if (!progress && outOfReach(view)) {
    return (
      <div className="can-list">
        <p className="pl-text" role="alert" data-signed-out={contact === "signedOut" ? "" : undefined}>{contact === "signedOut" ? LESSONS.signedOut : PROGRESS.unreached}</p>
        {/* A plain link: a prefetch must never start the sign-in flow early. */}
        {contact === "signedOut" ? <a className="pl-chip" href={SIGN_IN}>{LESSONS.signIn}</a> : <button type="button" className="pl-chip" onClick={retry}>{PROGRESS.tryAgain}</button>}
      </div>
    );
  }
  if (!progress || !outline) {
    return <div className="can-list" aria-busy="true"><p className="sr-only" role="status">{PROGRESS.loading}</p>{[92, 78, 86].map((w) => <i key={w} className="can-blank" style={{ width: `${w}%` }} />)}</div>;
  }
  const groups = learned(progress, outline);
  return (
    <>
      {groups.length > 0 ? <div className="can-list">{groups.map((g) => <Course key={g.course.slug} group={g} />)}</div> : <FirstLines progress={progress} outline={outline} />}
      <SoFar progress={progress} outline={outline} />
    </>
  );
}

export function ProgressPage() {
  const view = useProgress();
  const outline = useOutline();
  const { progress } = view;
  const nothingYet = progress !== null && outline !== null && learned(progress, outline).length === 0;
  const halfway = progress !== null && Object.keys(progress.steps).length > 0;
  const intro = nothingYet ? (halfway ? PROGRESS.halfwayText : PROGRESS.firstText) : progress || !outOfReach(view) ? PROGRESS.intro : null;
  return (
    <div className="pl progress">
      <LearnerHeader current="progress" returnTo={PROGRESS_HREF} />
      <main id="main-content" tabIndex={-1} className="progress-main">
        <div className="progress-head">
          <h1 className="pl-title">{PROGRESS.title}</h1>
          {intro ? <p className="pl-text">{intro}</p> : null}
        </div>
        <Body view={view} outline={outline} />
      </main>
      {progress ? <LostContact {...view} /> : null}
    </div>
  );
}
