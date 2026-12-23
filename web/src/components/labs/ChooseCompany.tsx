"use client";

// The way into a practice: what they'll find out, one company we suggest, and seven more a tap away.

import "@/components/look/look.css";
import "./labs.css";
import { ArrowRight, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { LearnerHeader } from "@/components/chrome/LearnerHeader";
import { LessonLink, useOpening } from "@/components/lessons/LessonLink";
import { NotOpenYet } from "@/components/player/NotOpenYet";
import { lockedFrom, useIsoLayoutEffect } from "@/components/player/useClassroom";
import { SceneIcon } from "@/components/scene/icons";
import { LABS } from "@/copy/labs";
import type { LessonLocked } from "@/generated/classroom";
import type { LabView } from "@/generated/labs";
import { bffGet } from "@/lib/bff";
import { COMPANIES, labHref, type Company, type PracticeLab } from "@/lib/curriculum/practiceLabs";
import { readPractice } from "@/lib/practiceMemory";

interface Seen {
  /** Companies they've decided about in this practice. */
  done: readonly string[];
  /** The one they looked at last, here or in the other practice. */
  last: string | null;
}

/** Companies someone has decided about on this device. Another learner's don't count once we know who this is. */
const doneHere = (labId: string, learner?: string): string[] =>
  COMPANIES.map((c) => c.ticker).filter((ticker) => {
    const work = readPractice(labId, ticker);
    return work !== null && work.decision !== "none" && (!learner || !work.learner || work.learner === learner);
  });

/** What they've done here. The page works without it, so a backend that's away is no reason to say anything. */
function useSeen(lab: PracticeLab) {
  const [seen, setSeen] = useState<Seen>({ done: [], last: null });
  const [locked, setLocked] = useState<LessonLocked | null>(null);
  const [visit, setVisit] = useState(0);
  useIsoLayoutEffect(() => {
    setSeen({ done: doneHere(lab.id), last: null });
  }, [lab.id]);
  useEffect(() => {
    const control = new AbortController();
    bffGet<LabView>(`/api/labs/${encodeURIComponent(lab.id)}`, { signal: control.signal }).then(
      (view) => {
        setLocked(null);
        setSeen({ done: [...doneHere(lab.id, view.learner), ...view.decisions.map((d) => d.ticker)], last: view.company });
      },
      (error: unknown) => setLocked(lockedFrom(error)),
    );
    return () => control.abort();
  }, [lab.id, visit]);
  return { ...seen, locked, lookAgain: () => setVisit((n) => n + 1) };
}

function About({ company, done }: { company: Company; done: boolean }) {
  return (
    <>
      <span className="choose-icon"><SceneIcon name={company.icon} size={23} /></span>
      <b>{company.name}{done ? <em><Check size={16} strokeWidth={2.4} aria-hidden="true" />{LABS.done}</em> : null}</b>
      <small>{company.about}</small>
    </>
  );
}

function StartLabel({ children }: { children: string }) {
  return <>{useOpening() ? LABS.opening : children}<ArrowRight size={19} aria-hidden="true" /></>;
}

export function ChooseCompany({ lab }: { lab: PracticeLab }) {
  const { done, last, locked, lookAgain } = useSeen(lab);
  const open = COMPANIES.filter((c) => !done.includes(c.ticker));
  const suggested = open.find((c) => c.ticker === last) ?? open[0] ?? COMPANIES[0];
  return (
    <div className="pl choose">
      <LearnerHeader current="lessons" returnTo={labHref(lab.id)} />
      {locked ? <main id="main-content" tabIndex={-1} className="outline-none"><NotOpenYet why={locked} title={LABS.lockedTitle} onOpened={lookAgain} /></main> : (
        <main id="main-content" tabIndex={-1} className="choose-main">
          <div>
            <p className="pl-eyebrow">{LABS.kind}</p>
            <h1 className="pl-title">{lab.title}</h1>
            <p className="pl-text">{LABS.intro(lab.minutes, lab.findOut)}</p>
            <section className="choose-first" aria-label={done.length ? LABS.suggestedNext : LABS.suggested}>
              <p className="pl-eyebrow">{done.length ? LABS.suggestedNext : LABS.suggested}</p>
              <div className="choose-company"><About company={suggested} done={done.includes(suggested.ticker)} /></div>
              <LessonLink className="pl-go" data-ready="true" href={labHref(lab.id, suggested.ticker)} eager><StartLabel>{LABS.startWith(suggested.name)}</StartLabel></LessonLink>
            </section>
            <p className="choose-notes">{LABS.source} {LABS.optional}</p>
          </div>
          <section className="choose-others" aria-labelledby="others">
            <h2 id="others">{LABS.others}</h2>
            <ul>
              {COMPANIES.filter((c) => c !== suggested).map((c) => (
                <li key={c.ticker}><LessonLink className="choose-company" href={labHref(lab.id, c.ticker)}><About company={c} done={done.includes(c.ticker)} /></LessonLink></li>
              ))}
            </ul>
          </section>
        </main>
      )}
    </div>
  );
}
