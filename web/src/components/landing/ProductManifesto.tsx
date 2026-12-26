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
import { HOW_IT_WORKS } from "@/copy/glass/landing";
import { BRAND } from "@/copy/glass/strings";
import { cn } from "@/lib/cn";
import { COURSE_STATS, HOW_IT_WORKS_HREF } from "@/lib/curriculum/courseCatalog";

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
    aiChat: "Invents formulas or guesses stock views",
    youtube: "Quality varies widely by channel",
    diversified: "Every answer grounded in Prof. Damodaran's lectures",
  },
  {
    dimension: "Clear step-by-step order",
    aiChat: "Blank prompt box — no guided path",
    youtube: "Scattered playlists with gaps & overlap",
    diversified: `${COURSE_STATS.courses} structured courses in clear sequence`,
  },
  {
    dimension: "Hands-on visuals",
    aiChat: "Long walls of static text",
    youtube: "Passive watching, easy to forget",
    diversified: `${COURSE_STATS.pictures} interactive pictures of ${COURSE_STATS.pictureKinds} kinds + one-tap simpler view`,
  },
  {
    dimension: "Practice checks",
    aiChat: "No real grading or proof it stuck",
    youtube: "No feedback on what you missed",
    diversified: `${COURSE_STATS.tests} five-question short tests (${COURSE_STATS.questions} questions, ${COURSE_STATS.professorQuestions} of them Prof. Damodaran's own)`,
  },
  {
    dimension: "Self-paced fluency",
    aiChat: "Unguided back-and-forth without finish line",
    youtube: "200+ scattered hours of pausing & notes",
    diversified: `${COURSE_STATS.lessons} guided lessons of ${COURSE_STATS.stepsPerLesson} steps with saved progress`,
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

export interface HonestyDemoProps {
  /** Show the quiet link to /how-it-works inside the honesty demo footer. */
  showHowItWorksLink?: boolean;
  /** Semantic heading level so standalone pages maintain clean outline order. */
  headingLevel?: "h2" | "h3";
}

/**
 * Interactive Honesty Demo showing grounded teaching from Prof. Damodaran's lectures vs.
 * a calm, principled refusal when asked for stock tips.
 */
export function HonestyDemo({
  showHowItWorksLink = true,
  headingLevel = "h3",
}: HonestyDemoProps) {
  const headingId = useId();
  const [mode, setMode] = useState<HonestyPromptMode>("course");
  const HeadingTag = headingLevel;

  return (
    <section
      aria-labelledby={headingId}
      className="rex-pane px-[var(--pane-inset)] py-[clamp(1.75rem,3vw,2.5rem)]"
    >
      <div className="mx-auto grid w-full max-w-[1240px] grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
        <div className="flex flex-col gap-3 lg:col-span-5">
          <div className="flex items-center gap-2">
            <ShieldCheck
              className="h-4 w-4 text-fin-cash-ink"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <HeadingTag
              id={headingId}
              className="text-[13px] font-semibold tracking-[-0.006em] text-[var(--ink)]"
            >
              The Honesty Promise
            </HeadingTag>
          </div>
          <p className="text-[14.5px] leading-[1.55] text-[var(--ink-2)]">
            Try both questions below to see how your guided tutor teaches timeless principles from
            Prof. Damodaran&apos;s notes — and politely declines stock tips instead of guessing.
          </p>

          <div
            role="group"
            aria-label="Compare tutor answers"
            className="lg-glass-segment mt-1 flex flex-col gap-1 rounded-[14px] p-1"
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
                    "group flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-[11px] border px-3.5 py-2.5 text-left transition-[background,border-color,box-shadow,color] duration-[180ms] motion-reduce:transition-none",
                    active
                      ? "lg-glass-segment-active"
                      : "border-transparent hover:bg-[var(--fill-soft)]",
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
                  <span
                    className={cn(
                      "text-[13.5px] font-medium leading-[1.4]",
                      active
                        ? "text-[var(--ink)]"
                        : "text-[var(--ink-2)] group-hover:text-[var(--ink)]",
                    )}
                  >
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
              "rounded-[14px] border bg-[var(--paper)] p-4 shadow-[inset_0_1px_0_rgb(255_255_255/0.8),0_1px_2px_rgba(24,29,22,0.04)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] sm:p-5",
              mode === "stock-tip" ? "border-fin-debt-border" : "border-fin-cash-border",
            )}
          >
            {mode === "course" ? (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-fin-cash-border bg-fin-cash-bg px-2.5 py-1 text-[12px] font-medium text-fin-cash-ink">
                    <BookOpenCheck className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    <span>Grounded in Prof. Damodaran&apos;s lectures</span>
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

                <div className="flex flex-wrap items-center justify-between gap-3 border-t lg-glass-divider pt-3.5">
                  <span className="text-[12.5px] text-[var(--muted)]">
                    Source: Prof. Aswath Damodaran · Accounting, Lesson 3
                  </span>
                  {showHowItWorksLink ? (
                    <Link
                      href={HOW_IT_WORKS_HREF}
                      className="relative inline-flex max-[899px]:min-h-11 items-center gap-1.5 text-[13.5px] font-medium text-fin-equity-ink transition-colors hover:underline after:content-[''] after:absolute after:-inset-y-3 after:inset-x-0"
                    >
                      <span>See how lessons work</span>
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    </Link>
                  ) : (
                    <span className="text-[12.5px] text-[var(--muted)]">
                      Plain English · Verified notes
                    </span>
                  )}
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

                <div className="flex flex-wrap items-center justify-between gap-3 border-t lg-glass-divider pt-3.5">
                  <span className="text-[12.5px] text-[var(--muted)]">
                    Next step: Learn how to connect a company&apos;s story to its fair price
                  </span>
                  {showHowItWorksLink ? (
                    <Link
                      href={HOW_IT_WORKS_HREF}
                      className="relative inline-flex max-[899px]:min-h-11 items-center gap-1.5 text-[13.5px] font-medium text-fin-equity-ink transition-colors hover:underline after:content-[''] after:absolute after:-inset-y-3 after:inset-x-0"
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

      <ul
        aria-label={HOW_IT_WORKS.trustHeading}
        className="mx-auto mt-6 grid w-full max-w-[1240px] grid-cols-1 gap-3 border-t lg-glass-divider pt-5 sm:grid-cols-3"
      >
        {HOW_IT_WORKS.trust.map((point) => (
          <li
            key={point}
            className="flex items-start gap-2.5 text-[13px] leading-[1.5] text-[var(--ink-2)]"
          >
            <span
              aria-hidden="true"
              className="mt-0.5 inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink"
            >
              <Check className="h-2.5 w-2.5" strokeWidth={2.75} />
            </span>
            <span>{point}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export interface ProductManifestoProps {
  /** Anchor id on the outer section (defaults to "how-it-works" for cached /#how-it-works links). */
  id?: string;
  /** Show the quiet link to /how-it-works inside the honesty demo footer. */
  showHowItWorksLink?: boolean;
  /** Render the scannable comparison table above the Honesty Demo (default true). */
  showComparison?: boolean;
}

/**
 * Restrained macOS-style scannable comparison table paired with the interactive Honesty Demo.
 */
export function ProductManifesto({
  id = "how-it-works",
  showHowItWorksLink = true,
  showComparison = true,
}: ProductManifestoProps) {
  const headingId = useId();

  return (
    <section
      id={id}
      aria-labelledby={showComparison ? headingId : undefined}
      aria-label={showComparison ? undefined : "The Honesty Promise"}
      className="scroll-mt-[68px] flex flex-col gap-[var(--pane-gap)]"
    >
      {showComparison ? (
        <div className="rex-pane px-[var(--pane-inset)] py-[clamp(1.75rem,3vw,2.75rem)]">
          <div className="mx-auto w-full max-w-[1240px]">
            <div className="flex flex-col items-start justify-between gap-5 lg:flex-row lg:items-end">
              <div className="max-w-[44rem]">
                <p className="text-[12.5px] font-medium text-[var(--muted)]">
                  Why {BRAND.name}
                </p>
                <h2
                  id={headingId}
                  className="mt-2.5 font-display text-[clamp(26px,3vw,38px)] font-semibold leading-[1.06] tracking-[-0.032em] text-[var(--ink)]"
                >
                  Not a generic chatbot. Not 200 hours of passive videos.
                </h2>
              </div>

              <p className="max-w-[30rem] text-[15.5px] leading-[1.55] text-[var(--muted)] lg:text-right">
                Compare an open chatbot or scattered lecture playlists against a calm, guided
                finance learning path.
              </p>
            </div>

            {/* Restrained macOS-style scannable comparison table */}
            <div className="mt-6 overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] shadow-[inset_0_1px_0_rgb(255_255_255/0.8)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]">
              <table className="block w-full border-collapse text-left md:table md:table-fixed">
                <caption className="sr-only">
                  Comparison of Generic AI Chat, YouTube plus notes, and {BRAND.name}
                </caption>
                <colgroup className="hidden md:table-column-group">
                  <col className="w-[23.33%]" />
                  <col className="w-[22.22%]" />
                  <col className="w-[22.22%]" />
                  <col className="w-[32.23%]" />
                </colgroup>
                {/* Desktop Column Headers */}
                <thead className="hidden border-b border-[var(--rule)] bg-[var(--pane)]/60 text-[13px] font-semibold md:table-header-group">
                  <tr>
                    <th scope="col" className="px-5 py-3.5 text-left font-semibold text-[var(--muted)]">
                      What matters
                    </th>
                    <th
                      scope="col"
                      className="border-l border-[var(--rule)] px-5 py-3.5 text-left font-semibold text-[var(--ink-2)]"
                    >
                      Generic AI Chat
                    </th>
                    <th
                      scope="col"
                      className="border-l border-[var(--rule)] px-5 py-3.5 text-left font-semibold text-[var(--ink-2)]"
                    >
                      YouTube + Notes
                    </th>
                    <th
                      scope="col"
                      className="border-l border-[var(--rule)] bg-fin-cash-bg/55 px-5 py-3.5 text-left font-semibold text-[var(--ink)]"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Check
                          className="h-3.5 w-3.5 shrink-0 text-fin-cash-ink"
                          strokeWidth={2.5}
                          aria-hidden="true"
                        />
                        <span>{BRAND.name}</span>
                      </span>
                    </th>
                  </tr>
                </thead>

                <tbody className="block divide-y divide-[var(--rule)] md:table-row-group">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.dimension} className="block md:table-row">
                      {/* Dimension */}
                      <th
                        scope="row"
                        className="block px-5 pt-4 pb-2 text-left text-[14px] font-semibold text-[var(--ink)] md:table-cell md:py-4 md:align-middle"
                      >
                        {row.dimension}
                      </th>

                      {/* Generic AI Chat */}
                      <td className="block px-5 py-1.5 text-[13.5px] leading-[1.5] text-[var(--muted)] md:table-cell md:border-l md:border-[var(--rule)] md:py-4 md:align-middle">
                        <div className="md:flex md:items-center md:gap-2">
                          <span className="mr-1.5 font-medium text-[var(--ink-2)] md:hidden">
                            Generic AI Chat:
                          </span>
                          <Minus
                            className="hidden h-3.5 w-3.5 shrink-0 text-[var(--faint)] md:inline-block"
                            aria-hidden="true"
                          />
                          <span>{row.aiChat}</span>
                        </div>
                      </td>

                      {/* YouTube + Notes */}
                      <td className="block px-5 py-1.5 text-[13.5px] leading-[1.5] text-[var(--muted)] md:table-cell md:border-l md:border-[var(--rule)] md:py-4 md:align-middle">
                        <div className="md:flex md:items-center md:gap-2">
                          <span className="mr-1.5 font-medium text-[var(--ink-2)] md:hidden">
                            YouTube + Notes:
                          </span>
                          <Minus
                            className="hidden h-3.5 w-3.5 shrink-0 text-[var(--faint)] md:inline-block"
                            aria-hidden="true"
                          />
                          <span>{row.youtube}</span>
                        </div>
                      </td>

                      {/* Diversified */}
                      <td className="block bg-fin-cash-bg/40 px-5 pt-2.5 pb-4 text-[13.5px] font-medium leading-[1.5] text-[var(--ink)] md:table-cell md:border-l md:border-[var(--rule)] md:py-4 md:align-middle">
                        <div className="flex items-start gap-2.5 md:items-center">
                          <span
                            aria-hidden="true"
                            className="mt-0.5 inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink md:mt-0"
                          >
                            <Check className="h-2.5 w-2.5" strokeWidth={2.75} />
                          </span>
                          <span>
                            <span className="mr-1 text-fin-cash-ink md:hidden">
                              {BRAND.name}:
                            </span>
                            {row.diversified}
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      <HonestyDemo showHowItWorksLink={showHowItWorksLink} />
    </section>
  );
}
