"use client";

// Value a business yourself: four steps, each with one question, one picture and the numbers behind it.

import "@/components/look/look.css";
import "./value.css";
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check, Download, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, type ReactNode, type RefObject } from "react";
import { LearnerHeader } from "@/components/chrome/LearnerHeader";
import { WriteContext } from "@/components/scene/kit";
import { SceneView } from "@/components/scene/SceneView";
import { PICTURES, VALUE } from "@/copy/value";
import { cn } from "@/lib/cn";
import { findCountry, inWords } from "@/lib/finance/countries";
import { evaluateGuidedValuation } from "@/lib/finance/guidedValuation";
import { VALUE_HREF, WORKBOOK_HREF } from "@/lib/links";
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
    <fieldset className="who lg-glass-segment rounded-full p-1">
      <legend className="sr-only">{VALUE.who}</legend>
      {[false, true].map((own) => {
        const active = mine === own;
        return (
          <label
            key={String(own)}
            className={cn(
              "inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full px-3 py-2 text-center text-[13px] leading-tight font-medium transition-all select-none sm:px-5 sm:text-sm",
              "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--blue)]",
              active
                ? "lg-glass-segment-active font-semibold text-[var(--ink)]"
                : "text-[var(--ink-2)] hover:text-[var(--ink)]",
            )}
          >
            <input
              type="radio"
              name="who"
              className="sr-only"
              checked={active}
              onChange={() => onPick(own)}
            />
            {own ? VALUE.mine : VALUE.clinic}
          </label>
        );
      })}
    </fieldset>
  );
}

function StepBars({ at, reach, onGo }: { at: number; reach: number; onGo: (step: number) => void }) {
  return (
    <nav className="value-steps" aria-label={VALUE.steps}>
      {VALUE.titles.map((title, n) => {
        const active = n === at;
        const done = n < at;
        const locked = n > reach;
        return (
          <button
            key={title}
            type="button"
            aria-label={VALUE.goTo(n + 1, title)}
            aria-current={active ? "step" : undefined}
            data-done={done}
            disabled={locked}
            onClick={() => onGo(n)}
            className={cn(
              "value-step-pill min-h-[44px] w-full justify-start gap-2 rounded-2xl px-3 py-2 text-left text-[12.5px] leading-snug font-medium sm:rounded-full sm:px-3.5 sm:text-[13px]",
              active ? "lg-btn-primary text-white" : "lg-btn-glass text-[var(--ink)]",
              done && "value-step-done",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "flex size-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold tabular-nums",
                active
                  ? "border border-white/40 text-white"
                  : done
                    ? "bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]"
                    : "bg-[var(--fill-soft)] text-[var(--ink-2)]",
              )}
            >
              {done ? <Check className="size-3" strokeWidth={2.5} /> : n + 1}
            </span>{" "}
            <span className="min-w-0 flex-1 text-pretty">{title}</span>
          </button>
        );
      })}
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
  const noAnswerScenarios = result.scenarios.filter((s) => s.ownerValue === null);
  if (owners <= 0 && farOff <= 0 && noAnswerScenarios.length === 0) return null;
  return (
    <div className="value-callout lg-glass-tile">
      {owners > 0 ? (
        <p>
          {owes === 0 && spare === 0
            ? PICTURES.wholeOnly(money.close(total))
            : PICTURES.whole(
                money.close(total),
                owes ? money.exact(owes) : null,
                spare ? money.exact(spare) : null,
                money.close(total - owes + spare),
              )}
        </p>
      ) : null}
      {farOff > 0 ? (
        <p>{farOff < 100 ? PICTURES.farOff(percent(farOff)) : PICTURES.allFarOff}</p>
      ) : null}
      {noAnswerScenarios.map((s) => (
        <p key={s.discountRate}>{PICTURES.noAnswer(percent(s.discountRate ?? 0))}</p>
      ))}
    </div>
  );
}

export interface LessonLink { title: string; href: string }

interface StepProps {
  step: number;
  mine: boolean;
  business: Business;
  lesson: LessonLink;
  headingRef: RefObject<HTMLHeadingElement | null>;
  bar: (shown: Shown) => ReactNode;
}

function Step({ step, mine, business, lesson, headingRef, bar }: StepProps) {
  const headingId = useId();
  const { inputs, answered } = business;
  const waiting = waitingIn(step, answered, inputs) !== null;
  const shown = useMemo<Shown>(
    () => ({ inputs, result: evaluateGuidedValuation(inputs), money: moneyIn(inputs.currency), answered }),
    [inputs, answered],
  );
  const scene = useMemo(() => pictureFor(step, shown), [step, shown]);
  const picture = useRef<HTMLDivElement>(null);
  const { result, money } = shown;
  const [first] = VALUE.text;
  const text =
    step === 0
      ? mine
        ? first.mine
        : first.clinic
      : step === LAST
        ? VALUE.worthText(
            percent(result.wacc ?? 0),
            money.exact(100),
            money.exact(100 / (1 + (result.wacc ?? 0) / 100)),
          )
        : (VALUE.text[step] as string);
  const country = step === 2 && mine && inputs.countryPremium >= 0.5 ? findCountry(inputs.country) : null;

  // That was the last answer. On a phone the picture has been waiting for it. On a laptop it was there all along, so they
  // can carry on.
  const wasWaiting = useRef(waiting);
  useEffect(() => {
    if (wasWaiting.current && !waiting) {
      if (window.matchMedia("(max-width: 899px)").matches) {
        window.scrollTo({ top: 0 });
        picture.current?.focus({ preventScroll: true });
      } else {
        document.querySelector<HTMLElement>(".value-bar [data-ready='true']")?.focus();
      }
    }
    wasWaiting.current = waiting;
  }, [waiting]);

  return (
    <>
      <div ref={picture} className="value-picture lg-glass-pane" tabIndex={-1} data-waiting={waiting}>
        {scene ? (
          <WriteContext value={money.inPicture}>
            <SceneView scene={scene} />
          </WriteContext>
        ) : (
          <p className="value-empty" role={waiting ? undefined : "alert"}>
            {waiting || !result.issue ? VALUE.empty : VALUE.problems[result.issue]}
          </p>
        )}
      </div>

      <div className="value-words">
        <section className="value-panel lg-glass-card" aria-labelledby={headingId}>
          <div className="value-lead">
            <p className="value-step-eyebrow">
              <span className="lg-glass-pill lg-glass-tint inline-flex items-center px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums tracking-[0.02em]">
                {VALUE.step(step + 1)}
              </span>
            </p>
            <h2
              id={headingId}
              ref={headingRef}
              tabIndex={-1}
              className="font-display text-2xl leading-tight font-semibold tracking-tight text-[var(--ink)] outline-none sm:text-[28px]"
            >
              {VALUE.titles[step]}
            </h2>
          </div>

          <div className="pl-text value-narrative">
            <p>{text}</p>
            {country ? <p>{VALUE.inCountry(inWords(country.name), percent(inputs.countryPremium))}</p> : null}
            {step === LAST && !waiting && scene ? <WhoGetsWhat {...shown} /> : null}
          </div>

          <Numbers
            step={step}
            mine={mine}
            business={business}
            writing={writingIn(money)}
            said={scene?.say[0].text ?? null}
          />
          {step === LAST && !waiting && scene ? <SumsTable {...shown} /> : null}

          <p className="value-lesson">
            <BookOpen className="size-4 shrink-0 text-[var(--blue)]" aria-hidden="true" />
            <span>
              {VALUE.lesson}{" "}
              <Link href={lesson.href} data-course-content="">
                {lesson.title}
              </Link>
            </span>
          </p>
        </section>

        {bar(shown)}
      </div>
    </>
  );
}

function Further({ business, mine }: { business: Business; mine: boolean }) {
  return (
    <aside className="value-further lg-glass-card" aria-label={VALUE.fullTitle}>
      <div className="value-further-note">
        <p className="text-sm leading-relaxed text-[var(--ink-3)]">
          {VALUE.practice}
          {mine ? ` ${VALUE.keptHere}` : null}
        </p>
        {business.startAgain ? (
          <button
            type="button"
            onClick={business.startAgain}
            className="lg-btn-glass mt-3 min-h-[44px] gap-1.5 px-4 text-xs font-medium sm:text-[13px]"
          >
            <RotateCcw className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{mine ? VALUE.clear : VALUE.putBack}</span>
          </button>
        ) : null}
      </div>

      <hr className="lg-glass-divider my-4" />

      <div className="value-workbook-promo">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-base font-semibold tracking-tight text-[var(--ink)] sm:text-[17px]">
              {VALUE.fullTitle}
            </h2>
            <span className="lg-glass-pill inline-flex items-center px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-2)]">
              Full workbook
            </span>
          </div>
          <p className="text-sm leading-relaxed text-[var(--ink-2)]">{VALUE.fullText}</p>
        </div>
        <Link
          href={WORKBOOK_HREF}
          className="lg-btn-glass mt-3.5 inline-flex min-h-[44px] items-center gap-2 px-4 text-sm font-medium text-[var(--ink)]"
        >
          <span>{VALUE.fullLink}</span>
          <ArrowUpRight className="size-4 shrink-0 text-[var(--blue)]" aria-hidden="true" />
        </Link>
      </div>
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
    const hasBack = step > 0;
    const primary = waiting ? null : step < LAST ? (
      <button
        type="button"
        className="lg-btn-primary value-bar-primary min-h-[48px] gap-2 px-5 text-sm font-semibold"
        data-ready="true"
        onClick={() => go({ mine, step: step + 1 })}
      >
        <span>{VALUE.onward}</span>
        <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
      </button>
    ) : !mine ? (
      <button
        type="button"
        className="lg-btn-primary value-bar-primary min-h-[48px] gap-2 px-5 text-sm font-semibold"
        data-ready="true"
        onClick={() => go({ mine: true, step: 0 })}
      >
        <span>{VALUE.tryMine}</span>
        <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
      </button>
    ) : shown.result.issue === null ? (
      <button
        type="button"
        className="lg-btn-primary value-bar-primary min-h-[48px] gap-2 px-5 text-sm font-semibold"
        data-ready="true"
        onClick={() => saveText(asText(shown))}
      >
        <Download className="size-4 shrink-0" aria-hidden="true" />
        <span>{VALUE.save}</span>
      </button>
    ) : null;

    if (!hasBack && !primary) return null;

    return (
      <div className="value-bar">
        {hasBack ? (
          <button
            type="button"
            className="lg-btn-glass min-h-[48px] gap-1.5 px-4 text-sm font-medium"
            onClick={() => go({ mine, step: step - 1 })}
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            <span>{VALUE.back}</span>
          </button>
        ) : null}
        {primary}
      </div>
    );
  };

  return (
    <div className="pl value flex min-h-dvh flex-col">
      <LearnerHeader current="value" returnTo={VALUE_HREF} />
      <main id="main-content" tabIndex={-1} className="value-main w-full flex-1">
        <div className="value-header lg-glass-card">
          <div className="value-top">
            <div className="value-heading">
              <div className="value-title-row">
                <h1 className="font-display text-xl font-semibold tracking-tight text-[var(--ink)] sm:text-[26px]">
                  {VALUE.title}
                </h1>
                <span className="lg-glass-pill hidden items-center px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-2)] sm:inline-flex">
                  Valuation Workbench
                </span>
              </div>
              <p className="mt-1 hidden max-w-[60ch] text-sm leading-relaxed text-[var(--ink-3)] sm:block">
                {VALUE.metaDescription}
              </p>
            </div>
            <Who mine={mine} onPick={(next) => go({ mine: next, step })} />
          </div>
          {business ? (
            <StepBars at={step} reach={reach} onGo={(to) => go({ mine, step: to })} />
          ) : null}
        </div>

        {business ? (
          <Step
            key={here}
            step={step}
            mine={mine}
            business={business}
            lesson={lessons[step]}
            headingRef={heading}
            bar={bar}
          />
        ) : (
          <div className="value-loading lg-glass-card" aria-busy="true" role="status">
            <span className="sr-only">Loading valuation</span>
            <div className="value-skeleton-line value-skeleton-short" />
            <div className="value-skeleton-line value-skeleton-title" />
            <div className="value-skeleton-line" />
            <div className="value-skeleton-line value-skeleton-mid" />
          </div>
        )}

        {business ? <Further business={business} mine={mine} /> : null}
      </main>
    </div>
  );
}
