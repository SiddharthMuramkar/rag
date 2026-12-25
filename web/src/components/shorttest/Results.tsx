"use client";

// After the test: Liquid Glass verdict card, optional practice lab milestone,
// review links to exact lesson steps, demonstrated skills, and per-question
// glass feedback cards (missed first and open, right ones collapsible).

import {
  ArrowRight,
  BookOpen,
  BriefcaseBusiness,
  Check,
  CircleCheck,
  Plus,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, type CSSProperties } from "react";
import { Rich } from "@/components/scene/kit";
import { RESULT_COPY } from "@/copy/glass/assessment";
import { SHORT_TEST as T } from "@/copy/shortTest";
import type {
  AssessmentResultView,
  PostTestMilestoneView,
  QuestionResultView,
} from "@/generated/api";
import { cn } from "@/lib/cn";
import { lessonHref, stepHref } from "@/lib/links";
import { useOffline } from "@/lib/useOffline";
import { asExplanation, mainStep, shown, whereMissed } from "./afterwards";
import { useStart } from "./useStart";

const CASH_ACCENT = { "--fin-card-accent": "var(--fin-cash)" } as CSSProperties;
const DEBT_ACCENT = { "--fin-card-accent": "var(--fin-debt)" } as CSSProperties;
const GROWTH_ACCENT = { "--fin-card-accent": "var(--fin-growth)" } as CSSProperties;

const PASS_RING_RADIUS = 18;
const PASS_RING_CIRCUMFERENCE = 2 * Math.PI * PASS_RING_RADIUS;
const PASS_RING_STYLE = { "--ring-length": `${PASS_RING_CIRCUMFERENCE}` } as CSSProperties;

// Keeps the primary CTA styled as Tahoe Liquid Glass even when look.css (.pl-go) is present.
const PRIMARY_BTN_STYLE: CSSProperties = {
  marginLeft: 0,
  minHeight: 44,
  paddingInline: 20,
  fontSize: 14,
  fontWeight: 500,
  background: "var(--btn-primary-bg)",
  color: "#ffffff",
  borderColor: "var(--btn-primary-border)",
  boxShadow: "var(--btn-primary-shadow)",
};

const BTN_PRIMARY =
  "pl-go lg-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 px-5 text-[14px] font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60";
const BTN_GLASS =
  "lg-btn-glass inline-flex min-h-[44px] items-center justify-center gap-2 px-5 text-[14px] font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60";
const BTN_GHOST =
  "lg-btn-ghost inline-flex min-h-[44px] items-center justify-center gap-1.5 px-4 text-[14px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)] whitespace-nowrap";
const BTN_REVIEW =
  "lg-btn-glass inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 px-4 text-[13px] font-medium text-[var(--blue)] whitespace-nowrap";

interface NumberedQuestion {
  q: QuestionResultView;
  number: number;
}

interface MissedStep {
  sessionId: string;
  step: number;
  title: string;
  goal: string;
}

function PassRingEmblem() {
  return (
    <svg
      width="44"
      height="44"
      viewBox="0 0 44 44"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="size-11"
    >
      <circle
        cx="22"
        cy="22"
        r={PASS_RING_RADIUS}
        stroke="currentColor"
        strokeOpacity={0.2}
        strokeWidth="3"
      />
      <circle
        cx="22"
        cy="22"
        r={PASS_RING_RADIUS}
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray={PASS_RING_CIRCUMFERENCE}
        strokeDashoffset={0}
        transform="rotate(-90 22 22)"
        style={PASS_RING_STYLE}
        className="animate-ring-draw"
      />
      <path
        d="M14.5 22.5L19.5 27.5L29.5 16.5"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function uniqueMissedSteps(questions: readonly QuestionResultView[], leadStep: number): MissedStep[] {
  const byKey = new Map<string, MissedStep>();
  for (const q of questions) {
    if (q.correct) continue;
    const key = `${q.session_id}:${q.step}`;
    if (!byKey.has(key)) {
      byKey.set(key, {
        sessionId: q.session_id,
        step: q.step,
        title: q.step_title,
        goal: q.step_goal,
      });
    }
  }
  return [...byKey.values()].sort((a, b) => {
    if (a.step === leadStep && b.step !== leadStep) return -1;
    if (b.step === leadStep && a.step !== leadStep) return 1;
    return a.step - b.step;
  });
}

function AnswerBox({
  q,
  option,
  label,
  reply,
}: {
  q: QuestionResultView;
  option: string;
  label: string;
  reply: string;
}) {
  const right = option === q.right_option_id;
  const answerText = q.answers.find((a) => a.option_id === option)?.label;
  return (
    <div
      data-right={right}
      data-feedback={right ? "correct" : "missed"}
      className={cn(
        "rounded-[12px] border px-3.5 py-3",
        right
          ? "border-fin-cash-border bg-fin-cash-bg"
          : "border-fin-debt-border bg-fin-debt-bg",
      )}
    >
      <p
        className={cn(
          "text-[12px] font-semibold tracking-[0.01em]",
          right ? "text-fin-cash-ink" : "text-fin-debt-ink",
        )}
      >
        {label}
      </p>
      <div data-course-content="" className="mt-1 space-y-1.5">
        <p
          className={cn(
            "flex items-start justify-between gap-2 text-[15px] font-semibold leading-snug",
            right ? "text-fin-cash-ink" : "text-fin-debt-ink",
          )}
        >
          <span>{answerText}</span>
          {right ? <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2.5} /> : null}
        </p>
        <p className="text-[14.5px] leading-[1.55] text-[var(--ink)]">
          <Rich text={reply} />
        </p>
      </div>
    </div>
  );
}

function StepReviewLink({ q }: { q: QuestionResultView }) {
  return (
    <Link
      href={stepHref(q.session_id, q.step)}
      className="lg-btn-glass inline-flex min-h-[44px] max-w-full items-center justify-center gap-2 px-4 py-2 text-left text-[13.5px] font-medium text-[var(--blue)]"
    >
      <BookOpen aria-hidden="true" className="size-3.5 shrink-0" />
      <span data-course-content="">{T.stepLink(q.step, q.step_title)}</span>
      <ArrowRight aria-hidden="true" className="size-3.5 shrink-0" />
    </Link>
  );
}

function MissedCard({ q, number }: NumberedQuestion) {
  return (
    <article className="fin-metric-tile flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="fin-pill-glass border-[var(--glass-border)] px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--muted)]">
            Question {number}
          </span>
          {q.his_own ? (
            <span className="fin-pill-glass border-fin-growth-border bg-fin-growth-bg px-2.5 py-0.5 text-[11.5px] font-medium text-fin-growth-ink">
              {T.hisOwn}
            </span>
          ) : null}
        </div>
        <span className="fin-pill-glass inline-flex items-center gap-1.5 border-fin-debt-border bg-fin-debt-bg px-2.5 py-0.5 text-[12px] font-semibold text-fin-debt-ink">
          <RotateCcw aria-hidden="true" className="size-3 shrink-0" />
          {RESULT_COPY.skillNotYet}
        </span>
      </div>

      <h3
        data-course-content=""
        className="font-display text-[16.5px] font-semibold leading-snug tracking-[-0.012em] text-[var(--ink)]"
      >
        {q.prompt}
      </h3>

      {q.picked_option_id && q.reply_to_pick ? (
        <AnswerBox q={q} option={q.picked_option_id} label={T.picked} reply={q.reply_to_pick} />
      ) : (
        <p className="rounded-[12px] border border-fin-debt-border/75 bg-fin-debt-bg/75 px-3.5 py-2.5 text-[14px] leading-snug text-fin-debt-ink">
          {T.leftBlank}
        </p>
      )}

      <AnswerBox
        q={q}
        option={q.right_option_id}
        label={T.answer}
        reply={asExplanation(q.reply_to_right)}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
        <StepReviewLink q={q} />
      </div>
    </article>
  );
}

function GotItCard({ q, number }: NumberedQuestion) {
  return (
    <details className="fin-metric-tile group overflow-hidden">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--glass-tile-hover)] [&::-webkit-details-marker]:hidden">
        <span
          aria-hidden="true"
          className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink"
        >
          <Check className="size-3.5" strokeWidth={2.6} />
        </span>
        <span className="min-w-0 flex-1 space-y-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="fin-pill-glass border-[var(--glass-border)] px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums text-[var(--muted)]">
              Question {number}
            </span>
            {q.his_own ? (
              <span className="fin-pill-glass border-fin-growth-border bg-fin-growth-bg px-2 py-0.5 text-[11px] font-medium text-fin-growth-ink">
                {T.hisOwn}
              </span>
            ) : null}
            <span className="fin-pill-glass inline-flex items-center gap-1 border-fin-cash-border bg-fin-cash-bg px-2 py-0.5 text-[11px] font-semibold text-fin-cash-ink">
              <CircleCheck aria-hidden="true" className="size-3 shrink-0" />
              {RESULT_COPY.skillPassed}
            </span>
          </span>
          <span
            data-course-content=""
            className="block text-[14.5px] font-medium leading-snug text-[var(--ink)]"
          >
            {q.prompt}
          </span>
        </span>
        <Plus
          aria-hidden="true"
          className="size-4 shrink-0 text-[var(--muted)] transition-transform duration-200 group-open:rotate-45"
        />
      </summary>
      <div className="space-y-3 border-t border-[var(--line)] px-4 py-3.5">
        <AnswerBox q={q} option={q.right_option_id} label={T.picked} reply={q.reply_to_right} />
        <div className="flex flex-wrap items-center pt-0.5">
          <StepReviewLink q={q} />
        </div>
      </div>
    </details>
  );
}

function PracticeMilestoneCard({ lab }: { lab: PostTestMilestoneView }) {
  return (
    <aside
      data-testid="post-test-milestone"
      aria-label={T.lab.title}
      style={GROWTH_ACCENT}
      className="fin-widget-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0 space-y-1.5">
        <span className="fin-pill-glass inline-flex items-center gap-1.5 border-fin-growth-border bg-fin-growth-bg px-2.5 py-0.5 text-[11.5px] font-semibold text-fin-growth-ink">
          <BriefcaseBusiness aria-hidden="true" className="size-3.5 shrink-0" />
          {T.lab.title}
        </span>
        <h3
          data-course-content=""
          className="font-display text-[17px] font-semibold leading-snug tracking-[-0.01em] text-[var(--ink)]"
        >
          {lab.title}
        </h3>
        <p data-course-content="" className="text-[14px] leading-[1.55] text-[var(--ink-2)]">
          {lab.summary}
        </p>
      </div>

      <Link href={lab.href} className={BTN_REVIEW}>
        {T.lab.open}
        <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
      </Link>
    </aside>
  );
}

function ReviewStepsList({ steps }: { steps: readonly MissedStep[] }) {
  const baseId = useId();
  if (!steps.length) return null;
  return (
    <ul aria-label={RESULT_COPY.reviewListLabel} className="space-y-3">
      {steps.map((entry) => {
        const descId = `${baseId}-step-${entry.step}`;
        return (
          <li
            key={`${entry.sessionId}:${entry.step}`}
            className="fin-metric-tile flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-start gap-3">
              <BookOpen aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fin-debt-ink" />
              <div className="min-w-0 space-y-0.5">
                <p
                  id={descId}
                  data-course-content=""
                  className="text-[14.5px] font-medium leading-[1.45] text-[var(--ink)]"
                >
                  {T.stepLink(entry.step, entry.title)}
                </p>
                {entry.goal ? (
                  <p data-course-content="" className="text-[13.5px] leading-[1.5] text-[var(--ink-2)]">
                    {entry.goal}
                  </p>
                ) : null}
              </div>
            </div>
            <Link
              href={stepHref(entry.sessionId, entry.step)}
              aria-describedby={descId}
              className={BTN_REVIEW}
            >
              {RESULT_COPY.reviewStep}
              <ArrowRight aria-hidden="true" className="size-3.5 shrink-0" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function VerdictHero({ result }: { result: AssessmentResultView }) {
  const { questions, passed, next_session_id: next } = result;
  const resultHeadingId = useId();
  const main = mainStep(result);
  const again = useStart(result.session_id);
  const { offline, onNavigate } = useOffline();
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    title.current?.focus({ preventScroll: true });
  }, []);

  const rightCount = questions.filter((q) => q.correct).length;
  const totalCount = questions.length;
  const label = {
    step: T.goBack(main.to === "step" ? main.step : 1),
    lesson: T.nextLesson,
    lessons: T.lessons,
  }[main.to];

  const heroTone = passed
    ? "border-fin-cash-border/60 bg-fin-cash-bg/35"
    : "border-fin-debt-border/60 bg-fin-debt-bg/35";
  const heroInk = passed ? "text-fin-cash-ink" : "text-fin-debt-ink";
  const heroPillTone = passed
    ? "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink"
    : "border-fin-debt-border bg-fin-debt-bg text-fin-debt-ink";

  return (
    <section
      aria-labelledby={resultHeadingId}
      data-result={passed ? "passed" : "review"}
      className={cn(
        "lg-glass-card relative flex flex-col gap-5 overflow-hidden rounded-[20px] border p-5 sm:p-6",
        heroTone,
      )}
    >
      {passed ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-44 rounded-t-[20px] bg-[radial-gradient(110%_100%_at_18%_0%,color-mix(in_srgb,var(--fin-cash)_20%,transparent),transparent_68%),radial-gradient(90%_100%_at_55%_0%,color-mix(in_srgb,var(--fin-cash)_12%,transparent),transparent_72%)]"
        />
      ) : null}

      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start">
        <div className="relative flex shrink-0 items-center justify-center self-start">
          {passed ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-3 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--fin-cash)_30%,transparent)_0%,transparent_72%)]"
            />
          ) : null}
          <div
            aria-hidden="true"
            className={cn(
              "fin-score-medallion relative flex size-14 shrink-0 items-center justify-center rounded-full border",
              heroTone,
              heroInk,
            )}
          >
            {passed ? <PassRingEmblem /> : <RotateCcw className="size-6" />}
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              ref={title}
              tabIndex={-1}
              id={resultHeadingId}
              className={cn(
                "font-display text-[24px] font-semibold leading-snug tracking-[-0.02em] tabular-nums outline-none sm:text-[28px]",
                heroInk,
              )}
            >
              {T.headline(rightCount, totalCount, passed)}
            </h2>
            {totalCount > 0 ? (
              <span
                aria-hidden="true"
                className={cn(
                  "fin-pill-glass shrink-0 px-3 py-1 font-mono text-[13px] font-semibold tabular-nums",
                  heroPillTone,
                )}
              >
                {rightCount} / {totalCount}
              </span>
            ) : null}
          </div>
          <p className="text-[15.5px] leading-[1.6] text-[var(--ink-2)]">
            {T.where(whereMissed(questions))}
            {main.to === "lesson" && main.title ? ` ${T.nextUp(main.title)}` : null}
          </p>
        </div>
      </div>

      <div className="relative flex flex-wrap items-center gap-3">
        <Link
          href={main.href}
          onNavigate={onNavigate}
          className={BTN_PRIMARY}
          style={PRIMARY_BTN_STYLE}
        >
          {label}
          <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
        </Link>
        <button
          type="button"
          aria-busy={again.state === "opening"}
          disabled={again.state === "opening"}
          onClick={() => void again.start()}
          className={BTN_GLASS}
        >
          <RotateCcw aria-hidden="true" className="size-4 shrink-0" />
          {again.state === "opening" ? T.opening : T.again}
        </button>
        {!passed && next ? (
          <Link href={lessonHref(next)} className={BTN_GHOST}>
            <span>{T.onward}</span>
            <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </Link>
        ) : null}
      </div>

      {again.state === "failed" ? (
        <p
          role="alert"
          className="relative rounded-[12px] border border-fin-debt-border bg-fin-debt-bg px-3.5 py-2.5 text-[14px] leading-snug text-fin-debt-ink"
        >
          {T.didNotOpen}
        </p>
      ) : null}
      {offline ? (
        <p
          role="alert"
          className="relative rounded-[12px] border border-fin-debt-border bg-fin-debt-bg px-3.5 py-2.5 text-[14px] leading-snug text-fin-debt-ink"
        >
          {T.offlineNow}
        </p>
      ) : null}
    </section>
  );
}

export function Results({ result }: { result: AssessmentResultView }) {
  const skillsHeadingId = useId();
  const missedHeadingId = useId();
  const gotHeadingId = useId();

  const numbered: NumberedQuestion[] = result.questions.map((q, idx) => ({ q, number: idx + 1 }));
  const missed = numbered.filter(({ q }) => !q.correct);
  const got = numbered.filter(({ q }) => q.correct);
  const goals = shown(result.questions);
  const missedSummary = whereMissed(result.questions);
  const missedSteps = uniqueMissedSteps(result.questions, missedSummary.start);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      data-testid="test-result"
      className="mx-auto w-full max-w-[780px] flex-1 space-y-6 px-4 py-8 outline-none sm:px-6 sm:py-10"
    >
      <VerdictHero result={result} />

      {result.next_lab_milestone ? (
        <PracticeMilestoneCard lab={result.next_lab_milestone} />
      ) : null}

      <ReviewStepsList steps={missedSteps} />

      {goals.length > 0 ? (
        <section
          aria-labelledby={skillsHeadingId}
          className="fin-widget-card flex flex-col gap-3.5 p-5"
          style={CASH_ACCENT}
        >
          <h3
            id={skillsHeadingId}
            className="font-display text-[17px] font-semibold tracking-[-0.01em] text-[var(--ink)]"
          >
            {RESULT_COPY.skillsChecked}
          </h3>
          <ul className="space-y-2.5" data-course-content="">
            {goals.map((goal) => (
              <li
                key={goal}
                className="fin-metric-tile flex items-start gap-3 px-3.5 py-3 text-[14.5px] leading-[1.55]"
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink"
                >
                  <Check className="size-3.5" strokeWidth={2.6} />
                </span>
                <span className="text-[var(--ink)]">{goal}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {missed.length > 0 ? (
        <section
          aria-labelledby={missedHeadingId}
          className="fin-widget-card flex flex-col gap-3.5 p-5"
          style={DEBT_ACCENT}
        >
          <h2
            id={missedHeadingId}
            className="font-display text-[17px] font-semibold tracking-[-0.01em] text-[var(--ink)]"
          >
            {T.toLookAt(missed.length)}
          </h2>
          <div className="space-y-3">
            {missed.map((entry) => (
              <MissedCard key={entry.q.item_id} q={entry.q} number={entry.number} />
            ))}
          </div>
        </section>
      ) : null}

      {got.length > 0 ? (
        <section
          aria-labelledby={gotHeadingId}
          className="fin-widget-card flex flex-col gap-3.5 p-5"
          style={CASH_ACCENT}
        >
          <h2
            id={gotHeadingId}
            className="font-display text-[17px] font-semibold tracking-[-0.01em] text-[var(--ink)]"
          >
            {T.gotRight}
          </h2>
          <div className="space-y-2.5">
            {got.map((entry) => (
              <GotItCard key={entry.q.item_id} q={entry.q} number={entry.number} />
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}
