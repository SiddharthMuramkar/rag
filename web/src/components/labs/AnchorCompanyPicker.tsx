"use client";

import { useState } from "react";
import Link from "next/link";
import type { CompanyArchetype, CompanyCardView } from "@/generated/api";

const ARCHETYPE_LABELS: Readonly<Record<CompanyArchetype, string>> = {
  mature_cash_cow: "Mature Cash Generator",
  rd_heavy_growth: "R&D-Heavy Growth",
  inventory_lease_heavy: "Store & Lease Operator",
  cyclical_transition: "Cyclical Operator",
};

export interface AnchorCompanyPickerProps {
  labId?: string;
  starterCompanies: CompanyCardView[];
  allCompanies: CompanyCardView[];
  activeTicker: string | null;
  busy: boolean;
  error: string | null;
  canSkip: boolean;
  nextLessonHref: string | null;
  onSelect: (ticker: string) => void;
  onSkip?: () => void;
  onCancel?: () => void;
}

export function AnchorCompanyPicker({
  labId,
  starterCompanies,
  allCompanies,
  activeTicker,
  busy,
  error,
  canSkip,
  nextLessonHref,
  onSelect,
  onSkip,
  onCancel,
}: AnchorCompanyPickerProps) {
  const [showAll, setShowAll] = useState(false);
  const visibleCompanies = showAll ? allCompanies : starterCompanies;
  const hasMore = allCompanies.length > starterCompanies.length;

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-[920px] flex-1 px-4 py-8 sm:px-6"
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--emerald-deep,#106b4f)]">
            Real-World Lab Onboarding
          </p>
          <h1 className="font-serif text-[28px] font-semibold tracking-tight text-[var(--ink)]">
            Choose your Anchor Company
          </h1>
          <p className="max-w-[680px] text-[15px] leading-relaxed text-[var(--ink-muted)]">
            Pick one real public company to follow across the course. Every lab pairs your
            company with a built-in contrast peer from audited annual filings, and you can
            switch anytime.
          </p>
        </div>

        {error ? (
          <div
            role="alert"
            className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[14px] text-amber-950"
          >
            {error}
          </div>
        ) : null}

        <div className="grid gap-3.5 sm:grid-cols-2">
          {visibleCompanies.map((company) => {
            const isCurrent = activeTicker === company.ticker;
            return (
              <button
                key={company.ticker}
                type="button"
                disabled={busy}
                onClick={() => onSelect(company.ticker)}
                className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition ${
                  isCurrent
                    ? "border-[var(--emerald,#15803d)] bg-[var(--paper-raised,#fffdf9)] ring-2 ring-[var(--emerald,#15803d)]/20"
                    : "border-[var(--line)] bg-[var(--paper-raised,#fffdf9)] hover:border-[var(--ink-muted)]"
                } disabled:cursor-not-allowed disabled:opacity-60`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-block rounded-md bg-[var(--surface-subtle,#f3efe7)] px-2 py-0.5 font-mono text-[12px] font-semibold text-[var(--ink)]">
                        {company.ticker}
                      </span>
                      <h2 className="mt-1.5 text-[17px] font-semibold text-[var(--ink)]">
                        {company.name}
                      </h2>
                    </div>
                    <span className="text-[12px] font-medium text-[var(--ink-muted)]">
                      {company.fiscal_year_label}
                    </span>
                  </div>

                  <p className="text-[13px] text-[var(--ink-muted)]">
                    {company.sector} · {ARCHETYPE_LABELS[company.archetype]}
                  </p>

                  {company.complexity_note ? (
                    <p className="text-[12.5px] leading-snug text-[var(--ink-muted)]">
                      {company.complexity_note}
                    </p>
                  ) : null}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[var(--line)] pt-3 text-[12.5px]">
                  <span className="text-[var(--ink-muted)]">
                    Paired with{" "}
                    <strong className="font-semibold text-[var(--ink)]">
                      {labId === "lab.1_2"
                        ? company.contrast_peer_1_2
                        : company.contrast_peer_1_1}
                    </strong>
                  </span>
                  <span className="font-semibold text-[var(--emerald-deep,#106b4f)]">
                    {isCurrent ? "Current choice" : "Select company →"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-4">
          <div className="flex flex-wrap items-center gap-3">
            {hasMore ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowAll((prev) => !prev)}
                className="rounded-full border border-[var(--line)] px-4 py-2 text-[13.5px] font-medium text-[var(--ink)] hover:border-[var(--ink-muted)]"
              >
                {showAll
                  ? `Show featured ${starterCompanies.length}`
                  : `Show all ${allCompanies.length} companies`}
              </button>
            ) : null}

            {onCancel ? (
              <button
                type="button"
                disabled={busy}
                onClick={onCancel}
                className="rounded-full px-3.5 py-2 text-[13.5px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                Keep {activeTicker}
              </button>
            ) : null}
          </div>

          {canSkip && nextLessonHref ? (
            onSkip ? (
              <button
                type="button"
                disabled={busy}
                onClick={onSkip}
                className="text-[13.5px] font-medium text-[var(--ink-muted)] underline decoration-[var(--line)] underline-offset-4 hover:text-[var(--ink)] disabled:opacity-60"
              >
                Skip Lab 1.1 for now
              </button>
            ) : (
              <Link
                href={nextLessonHref}
                className="text-[13.5px] font-medium text-[var(--ink-muted)] underline decoration-[var(--line)] underline-offset-4 hover:text-[var(--ink)]"
              >
                Skip Lab 1.1 for now
              </Link>
            )
          ) : null}
        </div>
      </div>
    </main>
  );
}
