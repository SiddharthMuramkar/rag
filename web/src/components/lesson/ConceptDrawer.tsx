"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ConceptCardResponse } from "@/generated/api";

export interface ConceptDrawerProps {
  conceptId: string | null;
  onClose: () => void;
  onSelectConcept: (conceptId: string) => void;
}

export function ConceptDrawer({ conceptId, onClose, onSelectConcept }: ConceptDrawerProps) {
  const [loaded, setLoaded] = useState<{
    id: string;
    card: ConceptCardResponse | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!conceptId) {
      return;
    }
    let cancelled = false;
    async function fetchCard(id: string) {
      try {
        const res = await fetch(`/api/bff/api/curriculum/concepts/${encodeURIComponent(id)}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          throw new Error(`Could not load concept card (HTTP ${res.status}).`);
        }
        const json = (await res.json()) as ConceptCardResponse;
        if (!cancelled) {
          setLoaded({ id, card: json, error: null });
        }
      } catch (err) {
        if (!cancelled) {
          setLoaded({
            id,
            card: null,
            error: err instanceof Error ? err.message : "Failed to load concept definition.",
          });
        }
      }
    }
    void fetchCard(conceptId);
    return () => {
      cancelled = true;
    };
  }, [conceptId]);

  if (!conceptId) {
    return null;
  }

  const loading = loaded?.id !== conceptId;
  const card = loaded?.id === conceptId ? loaded.card : null;
  const error = loaded?.id === conceptId ? loaded.error : null;

  return (
    <aside
      aria-label="Concept definition drawer"
      className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[380px] flex-col border-l border-[var(--rule)] bg-[var(--paper)] shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-[var(--rule)] px-5 py-4">
        <p className="font-mono text-[11.5px] uppercase tracking-[0.1em] text-[var(--muted)]">
          Concept drawer
        </p>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full border border-[var(--rule)] px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
        >
          Close
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
        {loading ? (
          <p className="text-[13.5px] text-[var(--ink-2)]">Loading plain-language definition…</p>
        ) : error ? (
          <p
            role="alert"
            className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-3 text-[13px] text-[var(--fin-risk-ink)]"
          >
            {error}
          </p>
        ) : card ? (
          <>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-[var(--muted)]">
                  {card.concept.concept_id}
                </span>
                <span className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 font-mono text-[11px] uppercase text-[var(--ink-2)]">
                  {card.mastery.level}
                </span>
              </div>
              <h2 className="font-display text-[22px] font-semibold tracking-[-0.02em]">
                {card.concept.name}
              </h2>
              <p className="text-[14.5px] leading-[1.6] text-[var(--ink)]">
                {card.concept.plain_definition}
              </p>
            </div>

            {card.concept.abbreviations.length > 0 ? (
              <div className="space-y-1">
                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                  Also written as
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {card.concept.abbreviations.map((abbr) => (
                    <span
                      key={abbr}
                      className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 font-mono text-[12px]"
                    >
                      {abbr}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {card.concept.introduced_in_session_id ? (
              <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] p-3.5">
                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                  Where this is taught
                </p>
                <Link
                  href={`/learn/${encodeURIComponent(card.concept.introduced_in_session_id)}`}
                  onClick={onClose}
                  className="mt-1 inline-block text-[13.5px] font-medium text-[var(--blue)] underline underline-offset-2"
                >
                  {card.introduced_in_session_title ?? card.concept.introduced_in_session_id}
                </Link>
              </div>
            ) : null}

            {card.prerequisites.length > 0 ? (
              <div className="space-y-2">
                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                  Built on top of
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {card.prerequisites.map((pre) => (
                    <button
                      key={pre.concept_id}
                      type="button"
                      onClick={() => onSelectConcept(pre.concept_id)}
                      className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-3 py-1 text-[12.5px] text-[var(--ink)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                    >
                      {pre.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {card.dependents.length > 0 ? (
              <div className="space-y-2">
                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                  Unlocks next
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {card.dependents.map((dep) => (
                    <button
                      key={dep.concept_id}
                      type="button"
                      onClick={() => onSelectConcept(dep.concept_id)}
                      className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-3 py-1 text-[12.5px] text-[var(--ink)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                    >
                      {dep.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </aside>
  );
}
