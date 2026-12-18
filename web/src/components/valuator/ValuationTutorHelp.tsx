"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowUpRight, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { courseJourneyHref, lessonHref } from "@/lib/curriculum/courseCatalog";
import { guideNumber } from "@/lib/finance/guidedValuation";

export type ValuationTutorHelpProps = {
  snapshots: Record<string, string>;
  currentWacc?: number | null;
  stableGrowth?: number;
  terminalShare?: number | null;
  currency?: string;
  onClose?: () => void;
};

const COMPARE_YEARS = [1, 3, 5] as const;
const RATE_BUMPS = [1, 2, 3] as const;
const WACC_LESSON_HREF = lessonHref("session.4_13_hurdle_rates_weights_and_wacc");
const VALUATION_COURSE_HREF = courseJourneyHref("valuation");
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type GuideTopicId = "wacc-impact" | "growth-cap" | "profit-to-cash" | "owner-bridge";

function presentValueOf100(ratePct: number, year: number): number {
  return 100 / Math.pow(1 + ratePct / 100, year);
}

export function ValuationTutorHelp({
  snapshots,
  currentWacc = 9,
  stableGrowth = 3,
  terminalShare = null,
  currency = "USD",
  onClose,
}: ValuationTutorHelpProps) {
  const [bumpPts, setBumpPts] = useState<(typeof RATE_BUMPS)[number]>(2);
  const [activeTopic, setActiveTopic] = useState<GuideTopicId>("wacc-impact");
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const rafId = requestAnimationFrame(() => {
      if (closeBtnRef.current) {
        closeBtnRef.current.focus();
      } else {
        dialogRef.current?.focus();
      }
    });
    return () => {
      cancelAnimationFrame(rafId);
      const previous = previousFocusRef.current;
      previousFocusRef.current = null;
      if (previous?.isConnected) {
        previous.focus();
      }
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (onClose) {
          event.preventDefault();
          onClose();
        }
        return;
      }
      if (event.key !== "Tab") return;
      const root = dialogRef.current;
      if (!root) return;
      const focusables = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusables.length === 0) {
        event.preventDefault();
        root.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && root.contains(active);
      if (event.shiftKey) {
        if (!inside || active === first || active === root) {
          event.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        event.preventDefault();
        first.focus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const hasValidWacc = currentWacc !== null && Number.isFinite(currentWacc) && currentWacc > 0;
  const baseRate = hasValidWacc ? currentWacc : 9;
  const higherRate = baseRate + bumpPts;
  const unitLabel = currency === "USD" ? "$" : `${currency} `;
  const spread = hasValidWacc && Number.isFinite(stableGrowth) ? baseRate - stableGrowth : null;

  const sanityCheck: {
    tone: "risk" | "caution" | "healthy";
    title: string;
    detail: string;
  } = (() => {
    if (!hasValidWacc || spread === null) {
      return {
        tone: "caution",
        title: "Enter financing inputs to check your spread",
        detail:
          "Once WACC and lasting growth are both defined, verify that your discount rate stays comfortably above perpetual growth.",
      };
    }
    if (spread <= 0) {
      return {
        tone: "risk",
        title: "Lasting growth must stay below WACC",
        detail: `Your lasting growth (${guideNumber(stableGrowth)}%) is at or above WACC (${guideNumber(baseRate)}%). No business can outgrow its discount rate forever — lower lasting growth or review your risk inputs.`,
      };
    }
    if (spread < 2) {
      return {
        tone: "caution",
        title: `Tight spread (${guideNumber(spread)} pts between WACC and growth)`,
        detail:
          "Because terminal value divides by (WACC − lasting growth), a spread under 2 percentage points makes estimated value highly sensitive to small assumption changes.",
      };
    }
    if (stableGrowth > 5) {
      return {
        tone: "caution",
        title: `Check perpetual growth (${guideNumber(stableGrowth)}%)`,
        detail:
          "Long-run perpetual growth rarely exceeds the risk-free rate in the same currency. If your currency has lower inflation, consider a more conservative lasting growth rate.",
      };
    }
    return {
      tone: "healthy",
      title: `Healthy spread (${guideNumber(spread)} pts above lasting growth)`,
      detail: `WACC (${guideNumber(baseRate)}%) stays cleanly above lasting growth (${guideNumber(stableGrowth)}%), keeping the terminal multiple anchored.`,
    };
  })();

  const sanityStyles = {
    risk: {
      wrap: "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)]",
      Icon: AlertCircle,
    },
    caution: {
      wrap: "border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] text-[var(--fin-debt-ink)]",
      Icon: Info,
    },
    healthy: {
      wrap: "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]",
      Icon: CheckCircle2,
    },
  }[sanityCheck.tone];
  const SanityIcon = sanityStyles.Icon;

  const topics: ReadonlyArray<{ id: GuideTopicId; label: string; body: string }> = [
    {
      id: "wacc-impact",
      label: "Why higher WACC lowers value",
      body: `Raising the discount rate from ${guideNumber(baseRate)}% to ${guideNumber(higherRate)}% increases the denominator (1 + WACC)^t for every future year. Distant cash flows compound that denominator more times, so terminal value shrinks the fastest even when your cash forecast is unchanged.`,
    },
    {
      id: "growth-cap",
      label: "Why WACC must exceed growth",
      body: `Cash arriving after Year 3 is valued using Cash / (WACC − lasting growth). At ${guideNumber(baseRate)}% WACC and ${guideNumber(stableGrowth)}% growth, the denominator is ${spread !== null ? `${guideNumber(spread)} percentage points` : "not yet defined"}. When growth approaches WACC, the multiple explodes; long-term growth cannot outpace the economy forever.`,
    },
    {
      id: "profit-to-cash",
      label: "Profit vs. free cash flow",
      body: "Accounting operating profit deducts depreciation (a non-cash spread of past equipment costs) and ignores new equipment purchases and working capital. Free cash flow to the firm (FCFF) adds depreciation back and subtracts real reinvestment so you value actual cash available to lenders and owners.",
    },
    {
      id: "owner-bridge",
      label: "Operating to owner value",
      body: "Discounting FCFF at WACC values the operating business as a whole (funded by both debt and equity). Add excess cash sitting outside operations and subtract debt owed to lenders to isolate what belongs to the owners.",
    },
  ];
  const currentTopic = topics.find((item) => item.id === activeTopic) ?? topics[0];
  const snapshotEntries = Object.entries(snapshots);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end bg-black/25 p-2 backdrop-blur-[2px] sm:items-stretch sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="valuation-help-heading"
        tabIndex={-1}
        className="lg-glass-sheet flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden outline-none sm:max-h-full"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--glass-divider-color)] px-5 py-4">
          <div className="min-w-0">
            <h3
              id="valuation-help-heading"
              className="font-display text-base font-semibold text-[var(--ink)]"
            >
              Valuation guide
            </h3>
            <p className="mt-0.5 text-xs text-[var(--ink-3)]">
              Discount-rate checks and worked rules tuned to your current numbers
            </p>
          </div>
          {onClose && (
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                className="lg-btn-glass h-8 px-3 text-xs font-medium"
                onClick={onClose}
              >
                Return to valuation
              </button>
              <button
                ref={closeBtnRef}
                type="button"
                aria-label="Close valuation guide"
                className="lg-btn-glass size-8 p-0"
                onClick={onClose}
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        <div className="studio-scroll flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
          {/* Discount-rate & terminal-growth sanity guidance */}
          <section aria-label="Discount rate and growth check" className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              <div className="lg-glass-tile p-2.5">
                <p className="text-[10.5px] font-medium text-[var(--ink-3)]">Current WACC</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums text-[var(--ink)]">
                  {hasValidWacc ? `${guideNumber(baseRate)}%` : "—"}
                </p>
              </div>
              <div className="lg-glass-tile p-2.5">
                <p className="text-[10.5px] font-medium text-[var(--ink-3)]">Lasting growth</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums text-[var(--ink)]">
                  {Number.isFinite(stableGrowth) ? `${guideNumber(stableGrowth)}%` : "—"}
                </p>
              </div>
              <div className="lg-glass-tile p-2.5">
                <p className="text-[10.5px] font-medium text-[var(--ink-3)]">WACC − growth</p>
                <p
                  className={cn(
                    "mt-0.5 text-sm font-semibold tabular-nums",
                    spread !== null && spread <= 0
                      ? "text-[var(--fin-risk-ink)]"
                      : "text-[var(--ink)]",
                  )}
                >
                  {spread !== null ? `${guideNumber(spread)} pts` : "—"}
                </p>
              </div>
            </div>

            <div
              className={cn(
                "flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs",
                sanityStyles.wrap,
              )}
            >
              <SanityIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-semibold">{sanityCheck.title}</p>
                <p className="mt-0.5 leading-relaxed opacity-90">{sanityCheck.detail}</p>
              </div>
            </div>

            {terminalShare !== null && Number.isFinite(terminalShare) && (
              <p className="rounded-xl bg-[var(--fill-soft)] px-3.5 py-2 text-xs leading-relaxed text-[var(--ink-2)]">
                <strong className="font-semibold text-[var(--ink)]">
                  {guideNumber(terminalShare)}% of operating value
                </strong>{" "}
                {terminalShare > 75
                  ? "comes from cash after Year 3. Verify your lasting growth rate and WACC first — they carry most of the weight."
                  : "comes from cash after Year 3, with the balance earned during Years 1–3."}
              </p>
            )}
          </section>

          {/* Built-in pure-local Quick two-rate comparison PV-of-$100 table */}
          <div
            data-testid="valuation-two-rate-comparison"
            className="rounded-xl border border-[var(--line)] bg-[var(--fill-soft)]/50 p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-[var(--ink)]">
                Quick two-rate comparison: today&apos;s value of {unitLabel}100 arriving later
              </p>
              <div
                className="lg-glass-segment inline-flex p-0.5"
                role="group"
                aria-label="Discount rate step"
              >
                {RATE_BUMPS.map((pts) => (
                  <button
                    key={pts}
                    type="button"
                    aria-pressed={bumpPts === pts}
                    onClick={() => setBumpPts(pts)}
                    className={cn(
                      "inline-flex h-7 min-h-[28px] min-w-[28px] items-center justify-center rounded-full px-2.5 text-[11px] font-medium transition-colors",
                      bumpPts === pts
                        ? "lg-glass-segment-active text-[var(--ink)]"
                        : "text-[var(--ink-3)] hover:text-[var(--ink)]",
                    )}
                  >
                    +{pts} {pts === 1 ? "pt" : "pts"}
                  </button>
                ))}
              </div>
            </div>

            <table className="mt-2.5 w-full table-fixed border-collapse text-left text-xs">
              <thead className="border-b border-[var(--line)] text-[var(--ink-3)]">
                <tr>
                  <th scope="col" className="py-1 pr-1 font-medium">
                    When cash arrives
                  </th>
                  <th scope="col" className="px-1 py-1 text-right font-medium">
                    At {guideNumber(baseRate)}%
                  </th>
                  <th scope="col" className="px-1 py-1 text-right font-medium">
                    At {guideNumber(higherRate)}%
                  </th>
                  <th scope="col" className="py-1 pl-1 text-right font-medium">
                    Change
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARE_YEARS.map((year) => {
                  const basePv = presentValueOf100(baseRate, year);
                  const higherPv = presentValueOf100(higherRate, year);
                  const diff = higherPv - basePv;
                  return (
                    <tr key={year} className="border-b border-[var(--line)] last:border-b-0">
                      <th scope="row" className="py-1.5 pr-1 font-normal">
                        Year {year}
                      </th>
                      <td className="px-1 py-1.5 text-right tabular-nums">
                        {unitLabel}
                        {guideNumber(basePv)}
                      </td>
                      <td className="px-1 py-1.5 text-right tabular-nums">
                        {unitLabel}
                        {guideNumber(higherPv)}
                      </td>
                      <td className="py-1.5 pl-1 text-right tabular-nums font-medium text-[var(--fin-risk-ink)]">
                        {guideNumber(diff)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Interactive plain-English topic explanations */}
          <section aria-label="Key valuation concepts" className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--ink-3)]">
              Explain a rule
            </p>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2" role="group" aria-label="Valuation guide topics">
              {topics.map((topic) => {
                const active = topic.id === currentTopic.id;
                return (
                  <button
                    key={topic.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setActiveTopic(topic.id)}
                    className={cn(
                      "lg-glass-tile px-3 py-2 text-left text-xs font-medium transition-all",
                      active
                        ? "lg-glass-tile-active text-[var(--ink)]"
                        : "text-[var(--ink-2)] hover:text-[var(--ink)]",
                    )}
                  >
                    {topic.label}
                  </button>
                );
              })}
            </div>
            <div
              data-testid="valuation-tutor-fallback"
              className="rounded-xl border border-[var(--line)] bg-[var(--fill-soft)]/50 p-3.5 text-xs leading-relaxed text-[var(--ink-2)]"
            >
              <p className="font-semibold text-[var(--ink)]">{currentTopic.label}</p>
              <p className="mt-1">{currentTopic.body}</p>
            </div>
          </section>

          {/* Current valuation figures summary */}
          {snapshotEntries.length > 0 && (
            <section aria-label="Your current figures" className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--ink-3)]">
                Your current figures
              </p>
              <div className="space-y-2">
                {snapshotEntries.map(([label, summary]) => (
                  <div key={label} className="lg-glass-tile p-3 text-xs">
                    <p className="font-semibold text-[var(--ink)]">{label}</p>
                    <p className="mt-0.5 tabular-nums leading-relaxed text-[var(--ink-2)]">
                      {summary}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Footer links to Course 5 Valuation lessons */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--glass-divider-color)] px-5 py-3.5">
          <Link
            href={VALUATION_COURSE_HREF}
            className="lg-btn-primary h-8 gap-1.5 px-3 text-xs font-medium"
          >
            <span>Course 5 Valuation lessons</span>
            <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
          </Link>
          <Link
            href={WACC_LESSON_HREF}
            className="lg-btn-glass h-8 gap-1 px-3 text-xs font-medium"
          >
            <span>WACC lesson</span>
            <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
