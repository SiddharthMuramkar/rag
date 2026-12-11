"use client";

import Link from "next/link";
import { useId, useState } from "react";
import {
  ArrowRight,
  BookOpenCheck,
  Check,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { VisionPill } from "@/components/brand/BrandMark";
import { cn } from "@/components/workspace/cn";
import { WIDGET_NAMES } from "@/lib/a2ui/schemas";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";

type GuardrailMode = "grounded" | "refusal";

interface ManifestoItem {
  title: string;
  body: string;
  accent?: "cash" | "equity";
}

const GUARDRAIL_PROMPTS: readonly {
  id: GuardrailMode;
  tag: string;
  prompt: string;
}[] = [
  {
    id: "grounded",
    tag: "In-syllabus · VAL-301",
    prompt: "Why does market value beat book value in WACC?",
  },
  {
    id: "refusal",
    tag: "Off-syllabus · Live trade",
    prompt: "Should I buy NVDA call options before earnings?",
  },
];

export function ProductManifesto() {
  const headingId = useId();
  const [mode, setMode] = useState<GuardrailMode>("grounded");

  const totalCourses = COURSE_MODULES.length;
  const totalUnits = getTotalUnitCount();
  const widgetCount = WIDGET_NAMES.length;
  const firstCourse = COURSE_MODULES[0];
  const lastCourse = COURSE_MODULES[COURSE_MODULES.length - 1];

  const isItems: readonly ManifestoItem[] = [
    {
      title: `A sequential ${totalCourses}-class finance course`,
      body: `${totalUnits} lessons from ${firstCourse.title} (${firstCourse.code}) to ${lastCourse.title} (${lastCourse.code}), building real intuition in order.`,
      accent: "cash",
    },
    {
      title: "An adaptive visual tutor",
      body: 'Hit "I don\'t understand" on any concept and the tutor drops jargon and swaps in a beginner-friendly visual breakdown (ConceptBreakdownMap, cash flow diagrams, analogies).',
      accent: "equity",
    },
    {
      title: `${widgetCount} live pure-SVG financial laboratories`,
      body: "WACC calculators, DCF sensitivity grids, fat-tail distributions, compounding curves, and statement bridges you manipulate directly.",
      accent: "cash",
    },
    {
      title: "Graded Mastery Tests & cloud sync",
      body: "Pass >= 75% to unlock the next lesson, remediate missed concepts immediately, and sync across devices via WorkOS + Neon Postgres.",
      accent: "equity",
    },
  ];

  const isntItems: readonly { title: string; body: string }[] = [
    {
      title: "Not a hallucinating generic chatbot",
      body: "Every explanation is strictly grounded in 10,503 chunks, 2,772 lecture slides, and 559 real exam items from Professor Damodaran's archive.",
    },
    {
      title: "Not investment advice or stock tips",
      body: "Ask for ticker picks or options trades and the tutor cleanly refuses instead of guessing.",
    },
    {
      title: "Not a passive 200-hour video dump",
      body: "You never sit passively watching slides; every concept step pairs concise dialogue with a live model you touch.",
    },
    {
      title: "Not a disconnected formula wiki",
      body: "Concepts build cumulatively from reading a balance sheet to valuing real options.",
    },
  ];

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-[var(--pane-gap)]"
    >
      {/* Editorial Section Header Pane */}
      <div className="rex-pane px-[var(--pane-inset)] py-[clamp(2rem,3.6vw,3rem)]">
        <div className="mx-auto flex w-full max-w-[1240px] flex-col items-start justify-between gap-5 lg:flex-row lg:items-end">
          <div className="max-w-[44rem]">
            <div className="flex flex-wrap items-center gap-2">
              <VisionPill>Clear Expectations · Built for Learners</VisionPill>
              <span className="inline-flex h-[22px] items-center rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 font-mono text-[11px] leading-none text-[var(--muted)]">
                Honest Positioning
              </span>
            </div>
            <h2
              id={headingId}
              className="mt-4 font-display text-[clamp(28px,3.6vw,44px)] font-semibold leading-[1.06] tracking-[-0.032em] text-[var(--ink)]"
            >
              What Diversified is — and what it refuses to be.
            </h2>
          </div>

          <p className="max-w-[30rem] text-[15px] leading-[1.55] text-[var(--muted)] lg:text-right">
            Finance education breaks down when tools blur teaching with hype. Here is the exact
            contract before you open Lesson 1.
          </p>
        </div>
      </div>

      {/* 2-Up Subgrid Pair Row: What It Is vs. What It Isn't */}
      <div className="rex-pair-row">
        {/* LEFT CARD: What Diversified Is (exactly 2 direct children for CSS subgrid alignment) */}
        <article
          aria-label="What Diversified is"
          className="rex-pane"
        >
          {/* Direct Child 1: Card Header */}
          <div className="relative border-b border-[var(--rule)] px-[var(--pane-inset)] pb-6 pt-[clamp(1.75rem,3vw,2.5rem)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[linear-gradient(90deg,var(--fin-cash),var(--fin-equity)_70%,transparent)]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--fin-cash-ink)]">
                <Check className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
                <span>Built for Mastery</span>
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                {totalCourses} classes · {widgetCount} labs
              </span>
            </div>

            <h3 className="mt-4 font-display text-[clamp(22px,2.2vw,28px)] font-semibold leading-[1.15] tracking-[-0.024em] text-[var(--ink)]">
              What Diversified is
            </h3>
            <p className="mt-1.5 text-[14.5px] leading-[1.5] text-[var(--muted)]">
              A structured, interactive corporate finance and valuation studio built around
              hands-on models.
            </p>
          </div>

          {/* Direct Child 2: 4-Item List */}
          <div className="px-[var(--pane-inset)] py-[clamp(1.5rem,2.8vw,2.25rem)]">
            <ul className="space-y-4">
              {isItems.map((item) => {
                const isEquity = item.accent === "equity";
                return (
                  <li
                    key={item.title}
                    className="flex items-start gap-3.5 rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-4"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border",
                        isEquity
                          ? "border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] text-[var(--fin-equity-ink)]"
                          : "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]",
                      )}
                    >
                      <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold leading-[1.35] tracking-[-0.012em] text-[var(--ink)]">
                        {item.title}
                      </p>
                      <p className="mt-1 text-[13.5px] leading-[1.55] text-[var(--ink-2)]">
                        {item.body}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </article>

        {/* RIGHT CARD: What Diversified Isn't (exactly 2 direct children for CSS subgrid alignment) */}
        <article
          aria-label="What Diversified isn't"
          className="rex-pane"
        >
          {/* Direct Child 1: Card Header */}
          <div className="relative border-b border-[var(--rule)] px-[var(--pane-inset)] pb-6 pt-[clamp(1.75rem,3vw,2.5rem)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[linear-gradient(90deg,var(--fin-risk),transparent_78%)]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--fin-risk-ink)]">
                <X className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
                <span>Hard Boundaries</span>
              </span>
              <span className="font-mono text-[11px] text-[var(--muted)]">
                Strict corpus guardrails
              </span>
            </div>

            <h3 className="mt-4 font-display text-[clamp(22px,2.2vw,28px)] font-semibold leading-[1.15] tracking-[-0.024em] text-[var(--ink)]">
              What Diversified isn&apos;t
            </h3>
            <p className="mt-1.5 text-[14.5px] leading-[1.5] text-[var(--muted)]">
              Clear guardrails keep explanations grounded in primary course material — never
              speculative noise.
            </p>
          </div>

          {/* Direct Child 2: 4-Item List */}
          <div className="px-[var(--pane-inset)] py-[clamp(1.5rem,2.8vw,2.25rem)]">
            <ul className="space-y-4">
              {isntItems.map((item) => (
                <li
                  key={item.title}
                  className="flex items-start gap-3.5 rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-4"
                >
                  <span
                    aria-hidden="true"
                    className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)]"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={2.4} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold leading-[1.35] tracking-[-0.012em] text-[var(--ink)]">
                      {item.title}
                    </p>
                    <p className="mt-1 text-[13.5px] leading-[1.55] text-[var(--ink-2)]">
                      {item.body}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </article>
      </div>

      {/* Interactive Honesty Test Strip */}
      <div className="rex-pane px-[var(--pane-inset)] py-[clamp(1.75rem,3vw,2.5rem)]">
        <div className="mx-auto grid w-full max-w-[1240px] grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          {/* Prompt Picker */}
          <div className="flex flex-col gap-3 lg:col-span-5">
            <div className="flex items-center gap-2">
              <ShieldCheck
                className="h-4 w-4 text-[var(--fin-cash-ink)]"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <span className="font-mono text-[11.5px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
                Try the guardrail
              </span>
            </div>
            <p className="text-[14.5px] leading-[1.5] text-[var(--ink-2)]">
              Compare how Pydantic AI&apos;s <span className="font-mono text-[13px] text-[var(--ink)]">GroundingGuardrailCapability</span> handles a syllabus concept versus a live trade request.
            </p>

            <div
              role="group"
              aria-label="Try the guardrail prompts"
              className="mt-1 flex flex-col gap-2"
            >
              {GUARDRAIL_PROMPTS.map((item) => {
                const active = mode === item.id;
                const isRefusal = item.id === "refusal";
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMode(item.id)}
                    className={cn(
                      "group flex w-full cursor-pointer flex-col items-start gap-1 rounded-[12px] border px-4 py-3 text-left transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none",
                      active
                        ? isRefusal
                          ? "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] shadow-xs"
                          : "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] shadow-xs"
                        : "border-[var(--rule)] bg-[var(--paper)] hover:border-[var(--line)] hover:bg-[var(--fill-soft)]",
                    )}
                  >
                    <span
                      className={cn(
                        "font-mono text-[10.5px] font-medium uppercase tracking-[0.06em]",
                        active
                          ? isRefusal
                            ? "text-[var(--fin-risk-ink)]"
                            : "text-[var(--fin-cash-ink)]"
                          : "text-[var(--muted)]",
                      )}
                    >
                      {item.tag}
                    </span>
                    <span className="text-[14px] font-medium leading-[1.35] text-[var(--ink)]">
                      &ldquo;{item.prompt}&rdquo;
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Guardrail Response Surface */}
          <div className="lg:col-span-7">
            <div
              role="status"
              aria-live="polite"
              className={cn(
                "rounded-[14px] border bg-[var(--paper)] p-5 shadow-[0_1px_2px_rgba(24,29,22,0.04)] sm:p-6",
                mode === "refusal"
                  ? "border-[var(--fin-risk-border)]"
                  : "border-[var(--fin-cash-border)]",
              )}
            >
              {mode === "grounded" ? (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--fin-cash-ink)]">
                      <BookOpenCheck className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      <span>Grounded Teaching</span>
                    </span>
                    <span className="font-mono text-[11.5px] font-medium text-[var(--muted)]">
                      VAL-301 · Slide 18
                    </span>
                  </div>

                  <p className="text-[14.5px] leading-[1.6] text-[var(--ink)]">
                    Cost of capital measures what investors demand to supply fresh capital today,
                    not what they paid historically. Book value reflects past accounting entries
                    and depreciation rules, whereas market values of equity and debt reflect the
                    true current claim on future cash flows.
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-3.5">
                    <span className="inline-flex items-center gap-2 rounded-full border border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] px-3 py-1 font-mono text-[11.5px] font-medium text-[var(--fin-equity-ink)]">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-[var(--fin-equity)]"
                      />
                      <span>Valuation · Session 04 · Cost of Capital</span>
                    </span>
                    <span className="font-mono text-[11px] text-[var(--muted)]">
                      Clean prose · Citations isolated in sources-surface
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--fin-risk-ink)]">
                      <ShieldAlert className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      <span>Honest Refusal · Out of Corpus</span>
                    </span>
                    <span className="font-mono text-[11.5px] text-[var(--muted)]">
                      GroundingGuardrailCapability
                    </span>
                  </div>

                  <p className="text-[14.5px] leading-[1.6] text-[var(--ink)]">
                    I cannot recommend buying or selling NVDA call options or predict earnings
                    moves. Diversified strictly teaches corporate finance and valuation methodology
                    from Professor Damodaran&apos;s syllabus and never provides live trade
                    recommendations or investment advice.
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-3.5">
                    <span className="font-mono text-[11.5px] text-[var(--muted)]">
                      Suggested syllabus topic: Real Options &amp; Valuation Uncertainty
                    </span>
                    <Link
                      href="/how-it-works"
                      className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[var(--fin-equity-ink)] transition-colors hover:underline"
                    >
                      <span>Learn how grounding works</span>
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
