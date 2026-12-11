"use client";

import Link from "next/link";
import { useId, useState } from "react";
import {
  ArrowRight,
  BookOpenCheck,
  Check,
  Minus,
  ShieldCheck,
} from "lucide-react";
import { VisionPill } from "@/components/brand/BrandMark";
import { cn } from "@/components/workspace/cn";

type HonestyPromptMode = "course" | "stock-tip";

interface ComparisonRow {
  dimension: string;
  aiChat: string;
  youtube: string;
  diversified: string;
}

const COMPARISON_ROWS: readonly ComparisonRow[] = [
  {
    dimension: "Trusted accuracy",
    aiChat: "Confidently invents formulas or guesses stock opinions when pressed.",
    youtube: "Quality and accuracy vary wildly from channel to channel.",
    diversified:
      "Every explanation comes directly from Prof. Damodaran's NYU Stern lectures — never guessed.",
  },
  {
    dimension: "Clear step-by-step order",
    aiChat: "Blank chat box — you already have to know what to ask next.",
    youtube: "Scattered playlists with overlap, gaps, and no clear starting point.",
    diversified:
      "Seven structured courses in order, building smoothly from basic statements to valuation.",
  },
  {
    dimension: "Hands-on visuals",
    aiChat: "Long walls of text that are hard to picture or remember.",
    youtube: "Passive watching — easy to zone out and forget by next week.",
    diversified:
      "Interactive charts and models you adjust yourself, plus one-tap simpler explanations.",
  },
  {
    dimension: "Real exam checks",
    aiChat: "No real grading or proof that the idea actually stuck.",
    youtube: "No feedback on what you understood or what you missed.",
    diversified:
      "Real NYU Stern post-class exam checks after every lesson, with clear explanations.",
  },
  {
    dimension: "Time to fluency",
    aiChat: "Hours of unguided back-and-forth without a finish line.",
    youtube: "200+ scattered hours of lectures, pausing, and note-taking.",
    diversified: "~22 focused hours in bite-sized 25-minute lessons you can finish at your own pace.",
  },
] as const;

const HONESTY_PROMPTS: readonly {
  id: HonestyPromptMode;
  tag: string;
  prompt: string;
}[] = [
  {
    id: "course",
    tag: "Course question",
    prompt: "Why can't we just use balance sheet numbers to value a company?",
  },
  {
    id: "stock-tip",
    tag: "Stock tip request",
    prompt: "Should I buy Nvidia before earnings?",
  },
] as const;

export interface ProductManifestoProps {
  /** Show the quiet link to /how-it-works inside the honesty demo footer. */
  showHowItWorksLink?: boolean;
}

/**
 * Plain-English comparison against Generic AI Chat and YouTube + Notes,
 * paired with an interactive Honesty Demo showing grounded teaching vs. calm refusal.
 */
export function ProductManifesto({ showHowItWorksLink = true }: ProductManifestoProps) {
  const headingId = useId();
  const [mode, setMode] = useState<HonestyPromptMode>("course");

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-[var(--pane-gap)]"
    >
      {/* 3-Column Comparison Pane */}
      <div className="rex-pane px-[var(--pane-inset)] py-[clamp(2.25rem,4vw,3.5rem)]">
        <div className="mx-auto w-full max-w-[1240px]">
          <div className="flex flex-col items-start justify-between gap-5 lg:flex-row lg:items-end">
            <div className="max-w-[44rem]">
              <VisionPill>Why Diversified</VisionPill>
              <h2
                id={headingId}
                className="mt-4 font-display text-[clamp(28px,3.6vw,44px)] font-semibold leading-[1.06] tracking-[-0.032em] text-[var(--ink)]"
              >
                Not a generic chatbot. Not 200 hours of passive videos.
              </h2>
            </div>

            <p className="max-w-[30rem] text-[15.5px] leading-[1.55] text-[var(--muted)] lg:text-right">
              You could ask an open chatbot or piece together online lectures — here is why a
              guided, interactive path makes finance actually stick.
            </p>
          </div>

          {/* Respectful 3-Column Comparison Table / Cards */}
          <div className="mt-8 grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Column 1: Generic AI Chat */}
            <article className="flex flex-col rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 sm:p-6">
              <div className="border-b border-[var(--rule)] pb-4">
                <p className="text-[12px] font-medium text-[var(--muted)]">Alternative 1</p>
                <h3 className="mt-1 font-display text-[21px] font-semibold tracking-[-0.022em] text-[var(--ink)]">
                  Generic AI Chat
                </h3>
                <p className="mt-1 text-[13.5px] leading-[1.45] text-[var(--muted)]">
                  Helpful for quick lookups, but unguided and prone to confident mistakes.
                </p>
              </div>
              <dl className="mt-4 flex flex-1 flex-col gap-3.5">
                {COMPARISON_ROWS.map((row) => (
                  <div key={row.dimension} className="flex items-start gap-2.5">
                    <Minus
                      className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--muted)]"
                      aria-hidden="true"
                    />
                    <div>
                      <dt className="text-[12.5px] font-semibold text-[var(--ink-2)]">
                        {row.dimension}
                      </dt>
                      <dd className="mt-0.5 text-[13.5px] leading-[1.5] text-[var(--muted)]">
                        {row.aiChat}
                      </dd>
                    </div>
                  </div>
                ))}
              </dl>
            </article>

            {/* Column 2: YouTube + Notes */}
            <article className="flex flex-col rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 sm:p-6">
              <div className="border-b border-[var(--rule)] pb-4">
                <p className="text-[12px] font-medium text-[var(--muted)]">Alternative 2</p>
                <h3 className="mt-1 font-display text-[21px] font-semibold tracking-[-0.022em] text-[var(--ink)]">
                  YouTube + Notes
                </h3>
                <p className="mt-1 text-[13.5px] leading-[1.45] text-[var(--muted)]">
                  Great free talks, but passive to watch and hard to turn into usable fluency.
                </p>
              </div>
              <dl className="mt-4 flex flex-1 flex-col gap-3.5">
                {COMPARISON_ROWS.map((row) => (
                  <div key={row.dimension} className="flex items-start gap-2.5">
                    <Minus
                      className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--muted)]"
                      aria-hidden="true"
                    />
                    <div>
                      <dt className="text-[12.5px] font-semibold text-[var(--ink-2)]">
                        {row.dimension}
                      </dt>
                      <dd className="mt-0.5 text-[13.5px] leading-[1.5] text-[var(--muted)]">
                        {row.youtube}
                      </dd>
                    </div>
                  </div>
                ))}
              </dl>
            </article>

            {/* Column 3: Diversified (Highlighted) */}
            <article className="relative flex flex-col overflow-hidden rounded-[14px] border border-fin-cash-border bg-[var(--paper)] p-5 shadow-xs sm:p-6">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[2.5px] bg-[linear-gradient(90deg,var(--fin-cash),var(--fin-equity)_75%,transparent)]"
              />
              <div className="border-b border-[var(--rule)] pb-4">
                <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-fin-cash-ink">
                  <Check className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden="true" />
                  <span>Built for lasting fluency</span>
                </p>
                <h3 className="mt-1 font-display text-[21px] font-semibold tracking-[-0.022em] text-[var(--ink)]">
                  Diversified
                </h3>
                <p className="mt-1 text-[13.5px] leading-[1.45] text-[var(--ink-2)]">
                  A calm, guided NYU Stern finance path with interactive visuals and real checks.
                </p>
              </div>
              <dl className="mt-4 flex flex-1 flex-col gap-3.5">
                {COMPARISON_ROWS.map((row) => (
                  <div key={row.dimension} className="flex items-start gap-2.5">
                    <span
                      aria-hidden="true"
                      className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink"
                    >
                      <Check className="h-3 w-3" strokeWidth={2.5} />
                    </span>
                    <div>
                      <dt className="text-[12.5px] font-semibold text-[var(--ink)]">
                        {row.dimension}
                      </dt>
                      <dd className="mt-0.5 text-[13.5px] leading-[1.5] text-[var(--ink-2)]">
                        {row.diversified}
                      </dd>
                    </div>
                  </div>
                ))}
              </dl>
            </article>
          </div>
        </div>
      </div>

      {/* Plain-English Honesty Demo Strip */}
      <div className="rex-pane px-[var(--pane-inset)] py-[clamp(1.75rem,3vw,2.5rem)]">
        <div className="mx-auto grid w-full max-w-[1240px] grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          <div className="flex flex-col gap-3 lg:col-span-5">
            <div className="flex items-center gap-2">
              <ShieldCheck
                className="h-4 w-4 text-fin-cash-ink"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <span className="text-[12.5px] font-semibold text-[var(--ink)]">
                The Honesty Promise
              </span>
            </div>
            <p className="text-[14.5px] leading-[1.55] text-[var(--ink-2)]">
              Try both questions below to see how your tutor teaches timeless principles from Prof.
              Damodaran&apos;s notes — and politely declines stock tips instead of guessing.
            </p>

            <div
              role="group"
              aria-label="Compare tutor answers"
              className="mt-1 flex flex-col gap-2"
            >
              {HONESTY_PROMPTS.map((item) => {
                const active = mode === item.id;
                const isStockTip = item.id === "stock-tip";
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMode(item.id)}
                    className={cn(
                      "group flex w-full cursor-pointer flex-col items-start gap-1 rounded-[12px] border px-4 py-3 text-left transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none",
                      active
                        ? isStockTip
                          ? "border-fin-debt-border bg-fin-debt-bg shadow-xs"
                          : "border-fin-cash-border bg-fin-cash-bg shadow-xs"
                        : "border-[var(--rule)] bg-[var(--paper)] hover:border-[var(--line)] hover:bg-[var(--fill-soft)]",
                    )}
                  >
                    <span
                      className={cn(
                        "text-[11.5px] font-semibold",
                        active
                          ? isStockTip
                            ? "text-fin-debt-ink"
                            : "text-fin-cash-ink"
                          : "text-[var(--muted)]",
                      )}
                    >
                      {item.tag}
                    </span>
                    <span className="text-[14px] font-medium leading-[1.4] text-[var(--ink)]">
                      &ldquo;{item.prompt}&rdquo;
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Response Surface */}
          <div className="lg:col-span-7">
            <div
              role="status"
              aria-live="polite"
              className={cn(
                "rounded-[14px] border bg-[var(--paper)] p-5 shadow-[0_1px_2px_rgba(24,29,22,0.04)] sm:p-6",
                mode === "stock-tip" ? "border-fin-debt-border" : "border-fin-cash-border",
              )}
            >
              {mode === "course" ? (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-fin-cash-border bg-fin-cash-bg px-2.5 py-1 text-[12px] font-medium text-fin-cash-ink">
                      <BookOpenCheck className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      <span>Grounded in NYU Stern lectures</span>
                    </span>
                    <span className="text-[12px] text-[var(--muted)]">
                      Accounting &amp; Valuation
                    </span>
                  </div>

                  <p className="text-[15px] leading-[1.62] text-[var(--ink)]">
                    A balance sheet is a history book — it records what a company paid for assets in
                    the past, adjusted by accounting rules. What a business is truly worth today
                    depends on the future cash it can generate, how fast it can grow, and how risky
                    those cash flows are.
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-3.5 text-[12.5px] text-[var(--muted)]">
                    <span>Source: Prof. Aswath Damodaran · Accounting, Lesson 3</span>
                    <span>Plain English · Verified notes</span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-fin-debt-border bg-fin-debt-bg px-2.5 py-1 text-[12px] font-medium text-fin-debt-ink">
                      <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      <span>Principled boundary · No stock tips</span>
                    </span>
                    <span className="text-[12px] text-[var(--muted)]">Education only</span>
                  </div>

                  <p className="text-[15px] leading-[1.62] text-[var(--ink)]">
                    I don&apos;t give stock tips or predict what a share price will do before
                    earnings. Instead, I can teach you Prof. Damodaran&apos;s framework for turning
                    any company&apos;s story and financial statements into your own calm estimate of
                    fair value.
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-3.5">
                    <span className="text-[12.5px] text-[var(--muted)]">
                      Next step: Learn how to connect a company&apos;s story to its fair price
                    </span>
                    {showHowItWorksLink ? (
                      <Link
                        href="/how-it-works"
                        className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-fin-equity-ink transition-colors hover:underline"
                      >
                        <span>See how lessons work</span>
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      </Link>
                    ) : null}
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
