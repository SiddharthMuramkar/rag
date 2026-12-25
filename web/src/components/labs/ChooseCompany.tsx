"use client";

// The way into a practice: a Liquid Glass intro hero, a spotlight glass card for our suggested company,
// and a seven-company glass card grid a tap away.

import "@/components/look/look.css";
import "./labs.css";
import { ArrowRight, Check, ChevronRight, FlaskConical } from "lucide-react";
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
import { cn } from "@/lib/cn";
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

function About({
  company,
  done,
  featured = false,
}: {
  company: Company;
  done: boolean;
  featured?: boolean;
}) {
  return (
    <>
      <span className={cn("choose-icon", featured && "choose-icon-featured")} aria-hidden="true">
        <SceneIcon name={company.icon} size={featured ? 24 : 21} />
      </span>
      <span className="choose-body">
        <span className="choose-head-row">
          <b className="choose-name">{company.name}</b>
          <span className="choose-ticker">{company.ticker}</span>
          {done ? (
            <em className="choose-done">
              <Check size={13} strokeWidth={2.6} aria-hidden="true" />
              <span>{LABS.done}</span>
            </em>
          ) : null}
        </span>
        <small className="choose-about">{company.about}</small>
      </span>
    </>
  );
}

function StartLabel({ children }: { children: string }) {
  return (
    <>
      <span>{useOpening() ? LABS.opening : children}</span>
      <ArrowRight size={18} className="choose-arrow" aria-hidden="true" />
    </>
  );
}

export function ChooseCompany({ lab }: { lab: PracticeLab }) {
  const { done, last, locked, lookAgain } = useSeen(lab);
  const open = COMPANIES.filter((c) => !done.includes(c.ticker));
  const suggested = open.find((c) => c.ticker === last) ?? open[0] ?? COMPANIES[0];
  const suggestedLabel = done.length ? LABS.suggestedNext : LABS.suggested;

  return (
    <div className="pl choose">
      <LearnerHeader current="lessons" returnTo={labHref(lab.id)} />
      {locked ? (
        <main id="main-content" tabIndex={-1} className="outline-none">
          <NotOpenYet why={locked} title={LABS.lockedTitle} onOpened={lookAgain} />
        </main>
      ) : (
        <main id="main-content" tabIndex={-1} className="choose-main">
          <header className="choose-hero lg-glass-card">
            <div className="choose-glow" aria-hidden="true" />
            <p className="choose-kind">
              <span className="lg-glass-pill lg-glass-tint inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-semibold tracking-[0.01em]">
                <FlaskConical className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{LABS.kind}</span>
              </span>
            </p>
            <h1 className="choose-title font-display">{lab.title}</h1>
            <p className="choose-intro">{LABS.intro(lab.minutes, lab.findOut)}</p>
            <p className="choose-notes lg-glass-divider">
              {LABS.source} {LABS.optional}
            </p>
          </header>

          <section className="choose-first lg-glass-card" aria-label={suggestedLabel}>
            <div className="choose-spotlight-glow" aria-hidden="true" />
            <p className="choose-eyebrow">{suggestedLabel}</p>
            <div className="choose-spotlight-body">
              <div className="choose-company choose-company-featured">
                <About company={suggested} done={done.includes(suggested.ticker)} featured />
              </div>
              <LessonLink
                className="choose-start lg-btn-primary"
                data-ready="true"
                href={labHref(lab.id, suggested.ticker)}
                eager
              >
                <StartLabel>{LABS.startWith(suggested.name)}</StartLabel>
              </LessonLink>
            </div>
          </section>

          <section className="choose-others" aria-labelledby="others">
            <h2 id="others" className="choose-others-heading font-display">
              {LABS.others}
            </h2>
            <ul className="choose-grid">
              {COMPANIES.filter((c) => c !== suggested).map((c) => {
                const isDone = done.includes(c.ticker);
                return (
                  <li key={c.ticker}>
                    <LessonLink
                      className={cn(
                        "choose-company choose-card lg-glass-tile",
                        isDone && "choose-card-done",
                      )}
                      href={labHref(lab.id, c.ticker)}
                    >
                      <About company={c} done={isDone} />
                      <ChevronRight
                        size={17}
                        strokeWidth={2}
                        className="choose-chevron"
                        aria-hidden="true"
                      />
                    </LessonLink>
                  </li>
                );
              })}
            </ul>
          </section>
        </main>
      )}
    </div>
  );
}
