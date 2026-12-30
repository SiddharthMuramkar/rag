"use client";

// Single-column Formula Vault list for Notebook Tab 2 (/notebook?tab=formulas).
// Fetches GET /api/vault/formulas, filters by All / Due / Pinned / Practiced + optional search,
// supports pinning (PATCH) and inline tap-only active recall via FormulaRecallCard.

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Pin, Search } from "lucide-react";
import { LessonLink } from "@/components/lessons/LessonLink";
import { NOTEBOOK } from "@/copy/notebook";
import type { FormulaVaultItem, FormulaVaultResponse } from "@/generated/api";
import { bffGet, bffPatch, isBffError, isSignedOut } from "@/lib/bff";
import { cn } from "@/lib/cn";
import { JOURNEY_HREF } from "@/lib/curriculum/courseCatalog";
import { lessonHref, NOTEBOOK_HREF, signInHref } from "@/lib/links";
import { FormulaRecallCard } from "./FormulaRecallCard";

export type VaultFilter = "all" | "due" | "pinned" | "practiced";

export interface FormulaVaultViewProps {
  /** Called whenever a formula recall completes so Worth Another Look stays in sync. */
  onRecallCompleted?: () => void;
  className?: string;
}

const FILTER_OPTIONS: readonly { id: VaultFilter; label: string }[] = [
  { id: "all", label: NOTEBOOK.vault.filterAll },
  { id: "due", label: NOTEBOOK.vault.filterDue },
  { id: "pinned", label: NOTEBOOK.vault.filterPinned },
  { id: "practiced", label: NOTEBOOK.vault.filterPracticed },
];

function matchesFilter(item: FormulaVaultItem, filter: VaultFilter): boolean {
  switch (filter) {
    case "due":
      return item.is_due;
    case "pinned":
      return item.state.pinned;
    case "practiced":
      return item.state.recall_count > 0;
    default:
      return true;
  }
}

function matchesQuery(item: FormulaVaultItem, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const hay = [
    item.formula.plain_name,
    item.formula.symbol,
    item.formula.expression_display,
    item.formula.plain_intuition,
    item.session_title,
  ]
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

export function FormulaVaultView({ onRecallCompleted, className }: FormulaVaultViewProps) {
  const [items, setItems] = useState<FormulaVaultItem[]>([]);
  const [error, setError] = useState<"lost" | "signedOut" | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [loadedNonce, setLoadedNonce] = useState<number | null>(null);
  const loading = loadedNonce !== reloadNonce && items.length === 0;

  const [filter, setFilter] = useState<VaultFilter>("all");
  const [query, setQuery] = useState("");
  const [openRecallId, setOpenRecallId] = useState<string | null>(null);
  const [pinBusyId, setPinBusyId] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    bffGet<FormulaVaultResponse>("/api/vault/formulas", { signal: controller.signal }).then(
      (data) => {
        if (controller.signal.aborted) return;
        setItems(Array.isArray(data.items) ? data.items : []);
        setError(null);
        setLoadedNonce(reloadNonce);
      },
      (err: unknown) => {
        if (controller.signal.aborted) return;
        setError(isSignedOut(err) ? "signedOut" : "lost");
        setLoadedNonce(reloadNonce);
      },
    );

    return () => controller.abort();
  }, [reloadNonce]);

  const handleTogglePin = useCallback(async (item: FormulaVaultItem) => {
    const id = item.formula.id;
    setPinBusyId(id);
    setPinError(null);
    try {
      const updated = await bffPatch<FormulaVaultItem>(
        `/api/vault/formulas/${encodeURIComponent(id)}`,
        { pinned: !item.state.pinned },
      );
      setItems((prev) => prev.map((entry) => (entry.formula.id === id ? updated : entry)));
    } catch (err: unknown) {
      if (isSignedOut(err)) {
        setError("signedOut");
      } else {
        setPinError(isBffError(err) ? err.message : NOTEBOOK.vault.pinError);
      }
    } finally {
      setPinBusyId((current) => (current === id ? null : current));
    }
  }, []);

  const handleRecallDone = useCallback(() => {
    setReloadNonce((n) => n + 1);
    onRecallCompleted?.();
  }, [onRecallCompleted]);

  const showControls = items.length >= 2;
  const visibleItems = useMemo(
    () => items.filter((item) => matchesFilter(item, filter) && matchesQuery(item, query)),
    [filter, items, query],
  );

  if (error === "signedOut") {
    return (
      <div data-signed-out="" className="lg-glass-card space-y-3 rounded-[16px] p-5">
        <p role="alert" className="text-[14.5px] leading-relaxed text-[var(--ink-2)]">
          {NOTEBOOK.vault.signedOut}
        </p>
        <a
          href={signInHref(`${NOTEBOOK_HREF}?tab=formulas`)}
          className="lg-btn-primary inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium"
        >
          {NOTEBOOK.vault.signIn}
        </a>
      </div>
    );
  }

  if (loading && items.length === 0) {
    return (
      <div aria-busy="true" className="lg-glass-card rounded-[16px] p-5">
        <p role="status" className="text-[14.5px] text-[var(--ink-2)]">
          {NOTEBOOK.vault.loading}
        </p>
      </div>
    );
  }

  if (error === "lost" && items.length === 0) {
    return (
      <div className="lg-glass-card space-y-3 rounded-[16px] p-5">
        <p role="alert" className="text-[14.5px] text-[var(--ink-2)]">
          {NOTEBOOK.vault.loadError}
        </p>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setReloadNonce((n) => n + 1);
          }}
          className="lg-btn-glass inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium text-[var(--ink)]"
        >
          {NOTEBOOK.vault.tryAgain}
        </button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div
        data-testid="formula-vault-empty"
        className="lg-glass-card space-y-3 rounded-[16px] p-6"
      >
        <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">
          {NOTEBOOK.vault.emptyTitle}
        </h2>
        <p className="text-[14.5px] leading-relaxed text-[var(--ink-2)]">
          {NOTEBOOK.vault.emptyBody}
        </p>
        <Link
          href={JOURNEY_HREF}
          className="lg-btn-primary inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium"
        >
          {NOTEBOOK.vault.emptyAction}
        </Link>
      </div>
    );
  }

  return (
    <div data-testid="formula-vault-view" className={cn("space-y-4", className)}>
      {showControls ? (
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="group"
            aria-label={NOTEBOOK.vault.filterGroupLabel}
            className="flex flex-wrap gap-1.5"
          >
            {FILTER_OPTIONS.map((opt) => {
              const active = filter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(opt.id)}
                  className={cn(
                    "inline-flex min-h-[44px] items-center rounded-full px-3.5 text-[13.5px] font-medium transition-colors",
                    active
                      ? "lg-glass-pill lg-glass-tint text-[var(--ink)]"
                      : "lg-btn-ghost text-[var(--ink-2)] hover:text-[var(--ink)]",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <label className="relative flex items-center sm:w-[220px]">
            <span className="sr-only">{NOTEBOOK.vault.searchLabel}</span>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 size-4 text-[var(--muted)]"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={NOTEBOOK.vault.searchPlaceholder}
              aria-label={NOTEBOOK.vault.searchLabel}
              className="min-h-[44px] w-full rounded-full border border-[var(--glass-border)] bg-[var(--paper)]/70 pl-9 pr-3.5 text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
            />
          </label>
        </div>
      ) : null}

      {pinError ? (
        <p role="alert" className="text-[13.5px] text-[var(--fin-risk-ink)]">
          {pinError}
        </p>
      ) : null}

      {visibleItems.length === 0 ? (
        <div className="lg-glass-card space-y-3 rounded-[16px] p-5">
          <p className="text-[14.5px] text-[var(--ink-2)]">{NOTEBOOK.vault.filteredEmpty}</p>
          <button
            type="button"
            onClick={() => {
              setFilter("all");
              setQuery("");
            }}
            className="lg-btn-glass inline-flex min-h-[44px] items-center px-4 text-[13.5px] font-medium text-[var(--ink)]"
          >
            {NOTEBOOK.vault.clearFilters}
          </button>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {visibleItems.map((item) => {
            const { formula, state } = item;
            const recallOpen = openRecallId === formula.id;
            const pinBusy = pinBusyId === formula.id;
            return (
              <li
                key={formula.id}
                data-testid="formula-vault-card"
                className="lg-glass-card space-y-3 rounded-[16px] p-4 sm:p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2
                        data-course-content=""
                        className="font-display text-[17px] font-semibold leading-snug text-[var(--ink)]"
                      >
                        {formula.plain_name}
                      </h2>
                      {item.is_due ? (
                        <span className="rounded-full border border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--fin-debt-ink)]">
                          {NOTEBOOK.vault.dueStatus}
                        </span>
                      ) : state.recall_count > 0 ? (
                        <span className="rounded-full border border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--fin-cash-ink)]">
                          {NOTEBOOK.vault.practicedStatus}
                        </span>
                      ) : null}
                    </div>
                    <p
                      data-course-content=""
                      className="text-[12.5px] text-[var(--muted)]"
                    >
                      {item.session_title}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={pinBusy}
                    aria-pressed={state.pinned}
                    aria-label={
                      state.pinned ? NOTEBOOK.vault.unpinAction : NOTEBOOK.vault.pinAction
                    }
                    onClick={() => void handleTogglePin(item)}
                    className={cn(
                      "inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border transition-colors",
                      state.pinned
                        ? "border-[var(--blue)] bg-[var(--blue-wash)] text-[var(--blue-deep)]"
                        : "border-[var(--glass-border)] bg-transparent text-[var(--muted)] hover:text-[var(--ink)]",
                    )}
                  >
                    <Pin aria-hidden="true" className="size-4" />
                  </button>
                </div>

                <p
                  data-course-content=""
                  className="rounded-[12px] border border-[var(--glass-border)] bg-[var(--paper)]/65 px-3.5 py-2.5 font-mono text-[14px] leading-relaxed tabular-nums text-[var(--ink)]"
                >
                  {formula.expression_display}
                </p>

                <p
                  data-course-content=""
                  className="text-[14px] leading-relaxed text-[var(--ink-2)]"
                >
                  {formula.plain_intuition}
                </p>

                <details className="rounded-[12px] border border-[var(--glass-border)] bg-[var(--paper)]/45 px-3.5">
                  <summary className="flex min-h-[44px] cursor-pointer items-center text-[13.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]">
                    {NOTEBOOK.vault.detailsToggle}
                  </summary>
                  <div className="space-y-3 border-t lg-glass-divider pb-3.5 pt-3 text-[13.5px] leading-relaxed">
                    {formula.variables.length > 0 ? (
                      <div className="space-y-1.5">
                        <p className="font-semibold text-[var(--ink)]">
                          {NOTEBOOK.vault.variablesHeading}
                        </p>
                        <dl className="space-y-1" data-course-content="">
                          {formula.variables.map((variable) => (
                            <div key={variable.symbol} className="flex flex-wrap gap-x-2">
                              <dt className="font-mono font-semibold text-[var(--ink)]">
                                {variable.symbol}
                              </dt>
                              <dd className="text-[var(--ink-2)]">{variable.meaning}</dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    ) : null}

                    <div className="space-y-0.5">
                      <p className="font-semibold text-[var(--ink)]">
                        {NOTEBOOK.vault.whenToUseHeading}
                      </p>
                      <p data-course-content="" className="text-[var(--ink-2)]">
                        {formula.when_to_use}
                      </p>
                    </div>

                    <div className="space-y-0.5">
                      <p className="font-semibold text-[var(--ink)]">
                        {NOTEBOOK.vault.commonTrapHeading}
                      </p>
                      <p data-course-content="" className="text-[var(--ink-2)]">
                        {formula.common_trap}
                      </p>
                    </div>
                  </div>
                </details>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    aria-expanded={recallOpen}
                    onClick={() => setOpenRecallId(recallOpen ? null : formula.id)}
                    className="lg-btn-primary inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium"
                  >
                    {recallOpen ? NOTEBOOK.vault.closeRecall : NOTEBOOK.vault.rememberCta}
                  </button>
                  <LessonLink
                    href={lessonHref(state.session_id)}
                    className="lg-btn-ghost inline-flex min-h-[44px] items-center px-3 text-[13.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
                  >
                    {NOTEBOOK.vault.openLesson}
                  </LessonLink>
                </div>

                {recallOpen ? (
                  <FormulaRecallCard
                    formulaId={formula.id}
                    formulaName={formula.plain_name}
                    formulaExpression={formula.expression_display}
                    onCompleted={handleRecallDone}
                    onClose={() => setOpenRecallId(null)}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
