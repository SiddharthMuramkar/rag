"use client";

// Value a business yourself: four steps, each with one question, one picture and the numbers behind it.

import "@/components/look/look.css";
import "./value.css";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { LearnerHeader } from "@/components/chrome/LearnerHeader";
import { WriteContext } from "@/components/scene/kit";
import { SceneView } from "@/components/scene/SceneView";
import { PICTURES, VALUE } from "@/copy/value";
import { VALUE_HREF, WORKBOOK_HREF } from "@/lib/links";
import { findCountry, inWords } from "@/lib/finance/countries";
import { evaluateGuidedValuation } from "@/lib/finance/guidedValuation";
import { moneyIn, percent, rough, THOUSAND, writingIn } from "./money";
import { Numbers } from "./Numbers";
import { pictureFor, type Shown } from "./pictures";
import { waitingIn } from "./questions";
import { asText, saveText } from "./sums";
import { SumsTable } from "./SumsTable";
import { useBusiness, type Business } from "./useBusiness";
import { useOwner } from "./useOwner";
import { usePlace } from "./usePlace";

const LAST = 3;

function Who({ mine, onPick }: { mine: boolean; onPick: (mine: boolean) => void }) {
  return (
    <fieldset className="who">
      <legend className="sr-only">{VALUE.who}</legend>
      {[false, true].map((own) => (
        <label key={String(own)}><input type="radio" name="who" className="sr-only" checked={mine === own} onChange={() => onPick(own)} />{own ? VALUE.mine : VALUE.clinic}</label>
      ))}
    </fieldset>
  );
}

function StepBars({ at, reach, onGo }: { at: number; reach: number; onGo: (step: number) => void }) {
  return (
    <nav className="value-steps" aria-label={VALUE.steps}>
      {VALUE.titles.map((title, n) => (
        <button key={title} type="button" aria-label={VALUE.goTo(n + 1, title)} aria-current={n === at ? "step" : undefined} data-done={n < at} disabled={n > reach} onClick={() => onGo(n)}><i aria-hidden="true" /></button>
      ))}
    </nav>
  );
}

/** Where the money splits, and how much of it rests on the far future. */
function WhoGetsWhat({ inputs, result, money }: Shown) {
  const { operatingValue: whole, ownerValue: owners, timeline } = result.base;
  if (whole === null || owners === null || whole <= 0) return null;
  const farOff = Math.round(timeline?.terminalShare ?? 0);
  // They might add these up, so the last one is worked out from the others as they stand on the page.
  const total = rough(whole * THOUSAND, 3);
  const [owes, spare] = [inputs.debt * THOUSAND, inputs.excessCash * THOUSAND];
  return (
    <>
      {owners > 0 ? <p>{owes === 0 && spare === 0 ? PICTURES.wholeOnly(money.close(total)) : PICTURES.whole(money.close(total), owes ? money.exact(owes) : null, spare ? money.exact(spare) : null, money.close(total - owes + spare))}</p> : null}
      {farOff > 0 ? <p>{farOff < 100 ? PICTURES.farOff(percent(farOff)) : PICTURES.allFarOff}</p> : null}
      {result.scenarios.filter((s) => s.ownerValue === null).map((s) => <p key={s.discountRate}>{PICTURES.noAnswer(percent(s.discountRate ?? 0))}</p>)}
    </>
  );
}

export interface LessonLink { title: string; href: string }

function Step({ step, mine, business, lesson, children, bar }: { step: number; mine: boolean; business: Business; lesson: LessonLink; children: ReactNode; bar: (shown: Shown) => ReactNode }) {
  const { inputs, answered } = business;
  const waiting = waitingIn(step, answered, inputs) !== null;
  const shown = useMemo<Shown>(() => ({ inputs, result: evaluateGuidedValuation(inputs), money: moneyIn(inputs.currency), answered }), [inputs, answered]);
  const scene = useMemo(() => pictureFor(step, shown), [step, shown]);
  const picture = useRef<HTMLDivElement>(null);
  const { result, money } = shown;
  const [first] = VALUE.text;
  const text = step === 0 ? (mine ? first.mine : first.clinic) : step === LAST ? VALUE.worthText(percent(result.wacc ?? 0), money.exact(100), money.exact(100 / (1 + (result.wacc ?? 0) / 100))) : VALUE.text[step] as string;
  const country = step === 2 && mine && inputs.countryPremium >= 0.5 ? findCountry(inputs.country) : null;

  // That was the last answer. On a phone the picture has been waiting for it. On a laptop it was there all along, so they
  // can carry on.
  const wasWaiting = useRef(waiting);
  useEffect(() => {
    if (wasWaiting.current && !waiting) {
      if (window.matchMedia("(max-width: 899px)").matches) {
        window.scrollTo({ top: 0 });
        picture.current?.focus({ preventScroll: true });
      } else document.querySelector<HTMLElement>(".value-bar .pl-go")?.focus();
    }
    wasWaiting.current = waiting;
  }, [waiting]);

  return (
    <>
      {children}
      <div ref={picture} className="value-picture" tabIndex={-1} data-waiting={waiting}>
        {scene ? <WriteContext value={money.inPicture}><SceneView scene={scene} /></WriteContext> : <p className="value-empty" role={waiting ? undefined : "alert"}>{waiting || !result.issue ? VALUE.empty : VALUE.problems[result.issue]}</p>}
      </div>
      <div className="value-words">
        <div className="pl-text">
          <p>{text}</p>
          {country ? <p>{VALUE.inCountry(inWords(country.name), percent(inputs.countryPremium))}</p> : null}
          {step === LAST && !waiting && scene ? <WhoGetsWhat {...shown} /> : null}
        </div>
        <Numbers step={step} mine={mine} business={business} writing={writingIn(money)} said={scene?.say[0].text ?? null} />
        {step === LAST && !waiting && scene ? <SumsTable {...shown} /> : null}
        <p className="value-lesson">{VALUE.lesson} <Link href={lesson.href} data-course-content="">{lesson.title}</Link></p>
        {bar(shown)}
      </div>
    </>
  );
}

function Further({ business, mine }: { business: Business; mine: boolean }) {
  return (
    <aside className="value-further">
      <p>{VALUE.practice}{mine ? ` ${VALUE.keptHere}` : null}</p>
      {business.startAgain ? <button type="button" onClick={business.startAgain}>{mine ? VALUE.clear : VALUE.putBack}</button> : null}
      <h2>{VALUE.fullTitle}</h2>
      <p>{VALUE.fullText} <Link href={WORKBOOK_HREF}>{VALUE.fullLink}</Link></p>
    </aside>
  );
}

export function ValuePage({ lessons }: { lessons: readonly LessonLink[] }) {
  const { clinic, mine: own } = useBusiness(useOwner());
  const [place, go] = usePlace();
  const heading = useRef<HTMLHeadingElement>(null);
  const { mine } = place;
  const business = mine ? own : clinic;
  // A step about their own business opens once the ones before it have their numbers.
  const reach = [0, 1, 2].find((n) => business && waitingIn(n, business.answered, business.inputs) !== null) ?? LAST;
  const step = business ? Math.min(place.step, reach) : 0;

  const here = `${mine}${step}`;
  const was = useRef(here);
  useEffect(() => {
    if (was.current === here) return;
    was.current = here;
    window.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [here]);

  const bar = (shown: Shown) => {
    const waiting = waitingIn(step, shown.answered, shown.inputs) !== null;
    return (
      <div className="value-bar">
        {step > 0 ? <button type="button" className="pl-chip" onClick={() => go({ mine, step: step - 1 })}>{VALUE.back}</button> : null}
        {waiting ? null
          : step < LAST ? <button type="button" className="pl-go" data-ready="true" onClick={() => go({ mine, step: step + 1 })}>{VALUE.onward}<ArrowRight size={18} aria-hidden="true" /></button>
          : !mine ? <button type="button" className="pl-go" data-ready="true" onClick={() => go({ mine: true, step: 0 })}>{VALUE.tryMine}</button>
          : shown.result.issue === null ? <button type="button" className="pl-go" data-ready="true" onClick={() => saveText(asText(shown))}>{VALUE.save}</button> : null}
      </div>
    );
  };

  return (
    <div className="pl value">
      <LearnerHeader returnTo={VALUE_HREF} />
      <main id="main-content" tabIndex={-1} className="value-main">
        <div className="value-top"><h1>{VALUE.title}</h1><Who mine={mine} onPick={(next) => go({ mine: next, step })} /></div>
        {business ? (
          <Step key={here} step={step} mine={mine} business={business} lesson={lessons[step]} bar={bar}>
            <div className="value-lead">
              <StepBars at={step} reach={reach} onGo={(to) => go({ mine, step: to })} />
              <p className="pl-eyebrow">{VALUE.step(step + 1)}</p>
              <h2 ref={heading} tabIndex={-1} className="pl-title">{VALUE.titles[step]}</h2>
            </div>
          </Step>
        ) : <div className="value-lead" aria-busy="true" />}
        {business ? <Further business={business} mine={mine} /> : null}
      </main>
    </div>
  );
}
